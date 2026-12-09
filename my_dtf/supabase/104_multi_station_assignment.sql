BEGIN;
CREATE OR REPLACE FUNCTION public.dtf_station_claim(p_key text, p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();m public.dtf_machines;d nexus_station_private.devices;h nexus_station_private.assignments;ts timestamptz;
begin
 if u is null or public.dtf_my_role()::text is distinct from 'printer' then raise exception 'الربط للطابع فقط';end if;
 perform public.dtf_require_shift();
 if p_token is null or length(p_token)<>64 then raise exception 'الحاسوب غير موثق';end if;
 perform pg_catalog.pg_advisory_xact_lock(73001334);
 if exists(select 1 from public.eco_machines where operator_id=u and active) then raise exception 'العامل معيّن لآلة Eco-Solvent';end if;
 select * into m from public.dtf_machines where active and printexp_id=p_key for update;
 if not found then raise exception 'الآلة غير مربوطة';end if;
 select * into d from nexus_station_private.devices where machine_id=m.id and printer_key=p_key and secret_hash=nexus_station_private.digest_token(p_token);
 if not found then raise exception 'الحاسوب غير موثق — اطلب من المدير ربطه';end if;
 select * into h from nexus_station_private.assignments where machine_id=m.id and ended_at is null;
 if h.worker_id=u and m.assigned_operator_id=u then return jsonb_build_object('machine_id',m.id,'name',m.name,'started_at',h.started_at,'machine_count',(SELECT count(*) FROM public.dtf_machines WHERE active AND assigned_operator_id=u));end if;
 ts:=clock_timestamp();
 -- Multiple machines may belong to the same worker. Only this machine changes.
 update nexus_station_private.assignments set ended_at=greatest(started_at,ts),end_reason='handover' where machine_id=m.id and ended_at is null;
 update public.dtf_machines set assigned_operator_id=u,operator_id=u where id=m.id;
 insert into nexus_station_private.assignments(machine_id,worker_id,device_name,started_at) values(m.id,u,d.device_name,ts);
 UPDATE public.dtf_orders SET printer_id=u WHERE machine_id=m.id AND status IN ('ready_to_print','printing') AND printer_id IS DISTINCT FROM u;
 return jsonb_build_object('machine_id',m.id,'name',m.name,'started_at',ts,'machine_count',(SELECT count(*) FROM public.dtf_machines WHERE active AND assigned_operator_id=u));
end$function$
;
CREATE OR REPLACE FUNCTION public.dtf_station_pair(p_key text, p_name text, p_token text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m uuid;
begin
 if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'غير مسموح';end if;
 if p_key is null or length(trim(p_key)) not between 1 and 128 or p_name is null or length(trim(p_name)) not between 1 and 100 or p_token is null or length(p_token)<>64 or p_token !~ '^[0-9a-f]{64}$' then raise exception 'معلومات الحاسوب غير صالحة';end if;
 perform pg_advisory_xact_lock(73001334);
 select id into m from public.dtf_machines where active and printexp_id=p_key for update;
 if m is null then raise exception 'قارئ هذا الحاسوب غير مربوط بآلة — اربطه أولاً من الإدارة';end if;
 insert into nexus_station_private.devices(machine_id,printer_key,device_name,secret_hash,paired_by) values(m,p_key,trim(p_name),nexus_station_private.digest_token(p_token),auth.uid()) on conflict(machine_id) do update set printer_key=excluded.printer_key,device_name=excluded.device_name,secret_hash=excluded.secret_hash,paired_by=excluded.paired_by,paired_at=now();
 return m;
end$function$
;
CREATE OR REPLACE FUNCTION public.dtf_switch_report(p_key text, p_token text, p_collector text, p_live jsonb, p_runs jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE mid uuid:=nexus_station_private.valid_device(p_key,p_token);r jsonb;
BEGIN
 IF mid IS NULL THEN RAISE EXCEPTION 'الحاسوب غير موثق' USING ERRCODE='42501';END IF;
 IF jsonb_typeof(p_live) IS DISTINCT FROM 'array' OR jsonb_typeof(p_runs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_live)>1 OR jsonb_array_length(p_runs)>100 THEN RAISE EXCEPTION 'Invalid report';END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_live) UNION ALL SELECT value FROM jsonb_array_elements(p_runs) LOOP
  IF r->>'printer_key' IS DISTINCT FROM p_key OR coalesce(r->>'source','') NOT IN ('printexp','printermanager') THEN RAISE EXCEPTION 'Invalid machine report';END IF;
 END LOOP;
 PERFORM 1 FROM public.dtf_machines WHERE id=mid FOR UPDATE;
 IF nexus_station_private.valid_device(p_key,p_token) IS DISTINCT FROM mid THEN RAISE EXCEPTION 'الحاسوب غير موثق' USING ERRCODE='42501';END IF;
 RETURN nexus_station_private.device_report_core(left(p_collector,80),p_live,p_runs,mid);
END $function$
;
CREATE OR REPLACE FUNCTION public.dtf_switch_workers(p_key text, p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE mid uuid:=nexus_station_private.valid_device(p_key,p_token);
BEGIN
 IF mid IS NULL THEN RAISE EXCEPTION 'الحاسوب غير موثق' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('machine',(SELECT name FROM public.dtf_machines WHERE id=mid),'machine_id',mid,'operator_id',(SELECT assigned_operator_id FROM public.dtf_machines WHERE id=mid),'workers',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'has_pin',s.user_id IS NOT NULL,'machine_count',(SELECT count(*) FROM public.dtf_machines m WHERE m.active AND m.assigned_operator_id=p.id)) ORDER BY p.full_name) FROM public.dtf_profiles p LEFT JOIN public.dtf_staff_pins s ON s.user_id=p.id WHERE p.active AND p.role='printer'),'[]'::jsonb));
END $function$
;
NOTIFY pgrst,'reload schema';
COMMIT;

BEGIN;
CREATE TABLE IF NOT EXISTS nexus_station_private.switch_attempts(scope text PRIMARY KEY,window_start timestamptz NOT NULL,attempts integer NOT NULL);
ALTER TABLE nexus_station_private.switch_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nexus_station_private.switch_attempts FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION nexus_station_private.valid_device(p_key text,p_token text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT d.machine_id FROM nexus_station_private.devices d JOIN public.dtf_machines m ON m.id=d.machine_id WHERE d.printer_key=p_key AND m.printexp_id=p_key AND m.active AND p_token ~ '^[0-9a-f]{64}$' AND d.secret_hash=nexus_station_private.digest_token(p_token)
$fn$;
REVOKE ALL ON FUNCTION nexus_station_private.valid_device(text,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.dtf_switch_workers(p_key text,p_token text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE mid uuid:=nexus_station_private.valid_device(p_key,p_token);
BEGIN
 IF mid IS NULL THEN RAISE EXCEPTION 'الحاسوب غير موثق' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('machine',(SELECT name FROM public.dtf_machines WHERE id=mid),'machine_id',mid,'workers',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'has_pin',s.user_id IS NOT NULL) ORDER BY p.full_name) FROM public.dtf_profiles p LEFT JOIN public.dtf_staff_pins s ON s.user_id=p.id WHERE p.active AND p.role='printer'),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_switch_workers(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_switch_workers(text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.dtf_switch_pin_check(p_key text,p_token text,p_worker uuid,p_pin text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE mid uuid:=nexus_station_private.valid_device(p_key,p_token);k text;n integer;h text;ts timestamptz:=clock_timestamp();
BEGIN
 IF mid IS NULL OR p_worker IS NULL OR p_pin IS NULL OR p_pin !~ '^[0-9]{4,6}$' THEN RETURN jsonb_build_object('ok',false);END IF;
 FOREACH k IN ARRAY ARRAY['machine:'||mid::text,'worker:'||p_worker::text] LOOP
  INSERT INTO nexus_station_private.switch_attempts(scope,window_start,attempts) VALUES(k,ts,1)
  ON CONFLICT(scope) DO UPDATE SET attempts=CASE WHEN switch_attempts.window_start<ts-interval '15 minutes' THEN 1 ELSE switch_attempts.attempts+1 END,window_start=CASE WHEN switch_attempts.window_start<ts-interval '15 minutes' THEN ts ELSE switch_attempts.window_start END RETURNING attempts INTO n;
  IF n>(CASE WHEN k LIKE 'worker:%' THEN 5 ELSE 20 END) THEN RETURN jsonb_build_object('ok',false,'locked',true);END IF;
 END LOOP;
 SELECT s.pin_hash INTO h FROM public.dtf_staff_pins s JOIN public.dtf_profiles p ON p.id=s.user_id WHERE p.id=p_worker AND p.active AND p.role='printer';
 IF h IS NULL OR extensions.crypt(p_pin,h) IS DISTINCT FROM h THEN RETURN jsonb_build_object('ok',false);END IF;
 DELETE FROM nexus_station_private.switch_attempts WHERE scope='worker:'||p_worker::text;
 RETURN jsonb_build_object('ok',true,'worker_id',p_worker);
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_switch_pin_check(text,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_switch_pin_check(text,text,uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION public.dtf_switch_initial_pin(p_worker uuid,p_pin text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501';END IF;
 IF p_pin IS NULL OR p_pin !~ '^[0-9]{4,6}$' OR NOT EXISTS(SELECT 1 FROM public.dtf_profiles WHERE id=p_worker AND active AND role='printer') THEN RAISE EXCEPTION 'تحقق من العامل والرمز';END IF;
 INSERT INTO public.dtf_staff_pins(user_id,pin_hash) VALUES(p_worker,extensions.crypt(p_pin,extensions.gen_salt('bf'))) ON CONFLICT(user_id) DO NOTHING;
 IF NOT FOUND THEN RAISE EXCEPTION 'للعامل رمز موجود بالفعل';END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_switch_initial_pin(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_switch_initial_pin(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.dtf_switch_station_valid(p_key text,p_token text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT coalesce(auth.uid() IS NOT NULL AND public.dtf_my_role()='printer' AND EXISTS(SELECT 1 FROM public.dtf_machines m WHERE m.id=nexus_station_private.valid_device(p_key,p_token) AND m.assigned_operator_id=auth.uid()),false)
$fn$;
REVOKE ALL ON FUNCTION public.dtf_switch_station_valid(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_switch_station_valid(text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.dtf_switch_revoke(p_machine uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(73001334);
 UPDATE public.dtf_machines SET assigned_operator_id=NULL,operator_id=NULL WHERE id=p_machine AND EXISTS(SELECT 1 FROM nexus_station_private.devices WHERE machine_id=p_machine);
 DELETE FROM nexus_station_private.devices WHERE machine_id=p_machine;
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_switch_revoke(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_switch_revoke(uuid) TO authenticated;
CREATE TABLE IF NOT EXISTS nexus_station_private.handover_boundaries(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,machine_id uuid NOT NULL REFERENCES public.dtf_machines(id),at timestamptz NOT NULL,old_worker uuid,new_worker uuid,run_key text,read_at timestamptz,meters numeric,progress numeric,active_seconds bigint,reliable boolean NOT NULL DEFAULT false,reason text NOT NULL);
ALTER TABLE nexus_station_private.handover_boundaries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nexus_station_private.handover_boundaries FROM PUBLIC,anon,authenticated;
CREATE INDEX IF NOT EXISTS nexus_handover_boundaries_machine_time ON nexus_station_private.handover_boundaries(machine_id,at);
CREATE OR REPLACE FUNCTION nexus_station_private.record_handover() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE l public.dtf_machine_live;ts timestamptz:=clock_timestamp();reliable boolean;
BEGIN
 IF NEW.assigned_operator_id IS NOT DISTINCT FROM OLD.assigned_operator_id OR NOT EXISTS(SELECT 1 FROM nexus_station_private.devices WHERE machine_id=NEW.id) THEN RETURN NEW;END IF;
 SELECT * INTO l FROM public.dtf_machine_live WHERE machine_id=NEW.id AND printer_key=NEW.printexp_id;
 reliable:=coalesce(l.activity IN ('printing','paused') AND l.live_run_key IS NOT NULL AND l.live_quality='consistent' AND l.read_at BETWEEN ts-interval '10 seconds' AND ts+interval '2 seconds' AND l.printed_m>=0 AND l.progress BETWEEN 0 AND 100,false);
 INSERT INTO nexus_station_private.handover_boundaries(machine_id,at,old_worker,new_worker,run_key,read_at,meters,progress,active_seconds,reliable,reason)
 VALUES(NEW.id,ts,OLD.assigned_operator_id,NEW.assigned_operator_id,coalesce(l.live_run_key,l.tracked_run_key),l.read_at,CASE WHEN reliable THEN l.printed_m END,CASE WHEN reliable THEN l.progress END,CASE WHEN reliable AND l.tracked_run_key=l.live_run_key THEN l.tracked_seconds END,reliable,CASE WHEN reliable THEN 'live_read' ELSE 'reading_unavailable' END);
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION nexus_station_private.record_handover() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS nexus_record_handover ON public.dtf_machines;
CREATE TRIGGER nexus_record_handover AFTER UPDATE OF assigned_operator_id ON public.dtf_machines FOR EACH ROW EXECUTE FUNCTION nexus_station_private.record_handover();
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
 if h.worker_id=u and m.assigned_operator_id=u then return jsonb_build_object('machine_id',m.id,'name',m.name,'started_at',h.started_at);end if;
 ts:=clock_timestamp();
 UPDATE public.dtf_machines x SET assigned_operator_id=NULL,operator_id=NULL WHERE x.id<>m.id AND x.assigned_operator_id=u AND EXISTS(SELECT 1 FROM nexus_station_private.devices v WHERE v.machine_id=x.id);
 update nexus_station_private.assignments set ended_at=greatest(started_at,ts),end_reason='handover' where machine_id=m.id and ended_at is null;
 update public.dtf_machines set assigned_operator_id=u,operator_id=u where id=m.id;
 insert into nexus_station_private.assignments(machine_id,worker_id,device_name,started_at) values(m.id,u,d.device_name,ts);
 UPDATE public.dtf_orders SET printer_id=u WHERE machine_id=m.id AND status IN ('ready_to_print','printing') AND printer_id IS DISTINCT FROM u;
 return jsonb_build_object('machine_id',m.id,'name',m.name,'started_at',ts);
end$function$
;
CREATE OR REPLACE FUNCTION nexus_station_private.device_report_core(p_collector text, p_live jsonb, p_runs jsonb, p_machine uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb; mid uuid; acked text[] := '{}'; rid uuid; m numeric; margin numeric; oc text; rev boolean;
begin
  if p_machine is null then raise exception 'Invalid device';end if;
  select coalesce(printexp_margin_cm, 0) / 100 into margin from dtf_settings where id = 1;
  for r in select * from jsonb_array_elements(coalesce(p_live, '[]')) loop
    if upper(coalesce(r->>'printer_key','')) like 'ECO-%' then
      RAISE EXCEPTION 'Unsupported device source';
    end if;
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if mid IS DISTINCT FROM p_machine THEN RAISE EXCEPTION 'Invalid device machine';END IF;
    insert into dtf_machine_live as l (printer_key, machine_id, printer_name, source, connection, activity, job_name, progress, printed_m, planned_m, collector, read_at, updated_at, remaining_seconds, copies_done, copies_total, live_quality, live_run_key, reader_diagnostic, speed_m_h, tracked_seconds, tracked_run_key, tracked_order_id)
    values (r->>'printer_key', mid, r->>'printer_name', coalesce(r->>'source','unknown'), coalesce(r->>'connection','unknown'), coalesce(r->>'activity','unknown'),
            r->>'job_name', (r->>'progress')::numeric, (r->>'printed_m')::numeric, (r->>'planned_m')::numeric, left(p_collector, 80), (r->>'read_at')::timestamptz, now(), case when (r->>'remaining_seconds') ~ '^[0-9]{1,6}$' then (r->>'remaining_seconds')::integer end, case when (r->>'copies_done') ~ '^[0-9]{1,5}$' then (r->>'copies_done')::integer end, case when (r->>'copies_total') ~ '^[0-9]{1,5}$' then (r->>'copies_total')::integer end, case when r->>'live_quality' in ('consistent','ambiguous') then r->>'live_quality' else 'unknown' end, case when r->>'activity' in ('printing','paused') then nullif(left(r->>'live_run_key',256),'') end, left(r->>'reader_diagnostic',120), case when (r->>'speed_m_h') ~ '^[0-9]{1,4}([.][0-9]{1,4})?$' and r->>'live_quality'='consistent' and r->>'activity'='printing' then (r->>'speed_m_h')::numeric end, case when (r->>'tracked_seconds') ~ '^[0-9]{1,8}$' then (r->>'tracked_seconds')::bigint end, nullif(left(r->>'tracked_run_key',256),''), case when mid is not null and nullif(r->>'tracked_run_key','') is not null and nullif(r->>'tracked_job_name','') is not null then public.dtf_job_order(r->>'printer_key',r->>'tracked_job_name') end)
    on conflict (printer_key) do update set machine_id = excluded.machine_id, printer_name = excluded.printer_name, source = excluded.source,
      connection = excluded.connection, activity = excluded.activity, job_name = excluded.job_name, progress = excluded.progress,
      printed_m = excluded.printed_m, planned_m = excluded.planned_m, collector = excluded.collector, read_at = excluded.read_at, updated_at = now(), remaining_seconds=excluded.remaining_seconds, copies_done=excluded.copies_done, copies_total=excluded.copies_total, live_quality=excluded.live_quality, live_run_key=excluded.live_run_key, reader_diagnostic=excluded.reader_diagnostic, speed_m_h=excluded.speed_m_h, tracked_seconds=excluded.tracked_seconds, tracked_run_key=excluded.tracked_run_key, tracked_order_id=excluded.tracked_order_id
      where excluded.read_at >= l.read_at;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p_runs, '[]')) loop
    if upper(coalesce(r->>'printer_key','')) like 'ECO-%' then
      RAISE EXCEPTION 'Unsupported device source';
    end if;
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if mid IS DISTINCT FROM p_machine THEN RAISE EXCEPTION 'Invalid device machine';END IF;
    oc := coalesce(r->>'outcome','unknown');
    rev := coalesce((r->>'needs_review')::boolean, false);
    if exists(select 1 from dtf_print_runs a where a.machine_id=mid and a.printer_key=r->>'printer_key' and a.collector=left(p_collector,80) and a.job_name=r->>'job_name' and a.planned_m=(r->>'planned_m')::numeric and a.ended_at=(r->>'started_at')::timestamptz and a.counted_in_stock and a.reported_m<(r->>'reported_m')::numeric) then
      rev:=true; r:=r||jsonb_build_object('review_note','تم خصم جزء سابق مرتبط بهذه الطبعة؛ يلزم تدقيق المخزون');
    end if;
    rid := null;
    insert into dtf_print_runs (run_key, printer_key, machine_id, source, source_run_id, job_name, planned_m, reported_m, outcome, started_at, ended_at, needs_review, review_note, collector, raw)
    values (r->>'run_key', r->>'printer_key', mid, coalesce(r->>'source','unknown'), r->>'source_run_id', r->>'job_name', (r->>'planned_m')::numeric, (r->>'reported_m')::numeric,
            oc, (r->>'started_at')::timestamptz, (r->>'ended_at')::timestamptz, rev, r->>'review_note', left(p_collector, 80), r->'raw')
    on conflict (run_key) do nothing
    returning id into rid;
    m := (r->>'reported_m')::numeric;
    if rid is not null and exists(select 1 from dtf_print_runs a join dtf_print_runs b on b.id=rid where a.machine_id=b.machine_id and a.printer_key=b.printer_key and a.collector=b.collector and a.job_name=b.job_name and a.planned_m=b.planned_m and a.ended_at=b.started_at and a.counted_in_stock and a.reported_m<b.reported_m) then
      rev:=true;
      update dtf_print_runs set needs_review=true,review_note='تم خصم جزء سابق مرتبط بهذه الطبعة؛ يلزم تدقيق المخزون' where id=rid;
    end if;
    if rid is not null and not rev and mid is not null and dtf_printexp_counts(mid) and coalesce(m, 0) > 0 then
      m := round(m + margin, 3);
      perform dtf_consume_film(m, case when oc = 'completed' then 'print' else 'waste' end::dtf_move_kind, null,
        (case when oc in ('cancelled','failed') then 'PrintExp run:'||rid::text||' ' else 'PrintExp: ' end) || coalesce(r->>'job_name', '—') || case oc when 'completed' then '' when 'cancelled' then ' (أُلغيت)' when 'failed' then ' (فشلت)' else ' (نتيجة غير معروفة)' end, mid);
      update dtf_print_runs set counted_in_stock = true, deducted_m = m where id = rid;
    end if;
    if rid is not null then perform nexus_push_private.integrity_reconcile(rid); end if;
    acked := acked || (r->>'run_key');
  end loop;
  return acked;
end $function$
;
REVOKE ALL ON FUNCTION nexus_station_private.device_report_core(text,jsonb,jsonb,uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.dtf_switch_report(p_key text,p_token text,p_collector text,p_live jsonb,p_runs jsonb) RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE mid uuid:=nexus_station_private.valid_device(p_key,p_token);r jsonb;
BEGIN
 IF mid IS NULL THEN RAISE EXCEPTION 'الحاسوب غير موثق' USING ERRCODE='42501';END IF;
 IF jsonb_typeof(p_live) IS DISTINCT FROM 'array' OR jsonb_typeof(p_runs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_live)>1 OR jsonb_array_length(p_runs)>100 THEN RAISE EXCEPTION 'Invalid report';END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_live) UNION ALL SELECT value FROM jsonb_array_elements(p_runs) LOOP
  IF r->>'printer_key' IS DISTINCT FROM p_key OR coalesce(r->>'source','') NOT IN ('printexp','printermanager') THEN RAISE EXCEPTION 'Invalid machine report';END IF;
 END LOOP;
 RETURN nexus_station_private.device_report_core(left(p_collector,80),p_live,p_runs,mid);
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_switch_report(text,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_switch_report(text,text,text,jsonb,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
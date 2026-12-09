BEGIN;
CREATE OR REPLACE FUNCTION public.dtf_station_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();r text:=public.dtf_my_role()::text;
begin
 if u is null or coalesce(r,'client') not in ('admin','manager','printer') then raise exception 'غير مسموح';end if;
 return jsonb_build_object('workers',CASE WHEN r IN ('admin','manager') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'has_pin',s.user_id IS NOT NULL) ORDER BY p.full_name) FROM public.dtf_profiles p LEFT JOIN public.dtf_staff_pins s ON s.user_id=p.id WHERE p.active AND p.role='printer'),'[]'::jsonb) ELSE '[]'::jsonb END,'devices',coalesce((select jsonb_agg(jsonb_build_object('machine_id',d.machine_id,'name',d.device_name,'printer_key',d.printer_key,'paired_at',d.paired_at)) from nexus_station_private.devices d where r in ('admin','manager') or exists(select 1 from public.dtf_machines m where m.id=d.machine_id and m.assigned_operator_id=u)),'[]'::jsonb),
 'assignments',coalesce((select jsonb_agg(to_jsonb(a) order by a.started_at desc) from (select a.* from nexus_station_private.assignments a where (r in ('admin','manager') or a.worker_id=u) and a.started_at>now()-interval '30 days' order by a.started_at desc limit 500)a),'[]'::jsonb),
 'runs',coalesce((select jsonb_agg(to_jsonb(x) order by x.started_at desc) from (select o.worker_id,p.machine_id,p.job_name,p.outcome,p.reported_m,p.started_at from nexus_station_private.run_owner o join public.dtf_print_runs p on p.id=o.run_id where (r in ('admin','manager') or o.worker_id=u) and p.started_at>now()-interval '30 days' order by p.started_at desc limit 1000)x),'[]'::jsonb));
end$function$
;
NOTIFY pgrst,'reload schema';
COMMIT;
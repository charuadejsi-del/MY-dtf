-- 080: staff-only download folder name and active print identity; no change to PrintExp reader.
create or replace function public.dtf_order_download_context(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager','designer','printer'),false) or not public.dtf_can_see_order(p_order) then raise exception 'غير مسموح' using errcode='42501';end if;
 return (select jsonb_build_object('client_name',p.full_name,'code',o.code) from public.dtf_orders o join public.dtf_profiles p on p.id=o.client_id where o.id=p_order);
end$$;
create or replace function public.dtf_active_print_clients()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager','printer'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('machine_id',m.id,'printer_key',l.printer_key,'job_name',l.job_name,'order_code',o.code,'client_name',p.full_name,'read_at',l.read_at))
 from public.dtf_machine_live l join public.dtf_machines m on m.id=l.machine_id and m.active and m.printexp_id=l.printer_key
 join public.dtf_orders o on o.id=public.dtf_job_order(l.printer_key,l.job_name) and o.machine_id=m.id and o.status='printing'
 join public.dtf_profiles p on p.id=o.client_id
 where public.dtf_industrial_machine_access(m.id) and l.connection='connected' and l.activity in ('printing','paused') and l.read_at between now()-interval '45 seconds' and now()+interval '15 seconds' and l.updated_at between now()-interval '45 seconds' and now()+interval '15 seconds' and nullif(trim(l.job_name),'') is not null),'[]'::jsonb);
end$$;
revoke all on function public.dtf_order_download_context(uuid),public.dtf_active_print_clients() from public,anon,authenticated;
grant execute on function public.dtf_order_download_context(uuid),public.dtf_active_print_clients() to authenticated;
notify pgrst,'reload schema';

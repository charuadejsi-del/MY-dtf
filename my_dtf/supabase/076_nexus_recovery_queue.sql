-- 076: current recovery queue. Do not infer a total when other files are still unprinted.
create function public.dtf_recovery_queue(p_machine uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role() in ('admin','manager','printer'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.code) from (
   select o.id order_id,o.code,o.machine_id,o.status::text status,
     public.dtf_order_expected_files(o.id) expected_files,
     s.jobs,s.pending,s.unknown_targets,s.remaining_m,
     greatest(coalesce(public.dtf_order_expected_files(o.id),1)-s.jobs_count-s.completed_other,0) other_files,
     nexus_quality_private.order_ready(o.id) all_ready,
     coalesce(public.dtf_printexp_counts(o.machine_id),false) auto_stock
   from public.dtf_orders o
   cross join lateral (
     select coalesce(jsonb_agg(to_jsonb(j) order by j.job_key),'[]'::jsonb) jobs,
       coalesce(sum(j.pending),0)::int pending,
       count(*) filter(where j.target_m is null)::int unknown_targets,
       case when count(*) filter(where j.target_m is null)=0 then coalesce(sum(j.remaining_m),0) end remaining_m,
       count(*)::int jobs_count,
       (select count(distinct lower(trim(r.job_name)))::int from public.dtf_print_runs r
         left join nexus_quality_private.recovery_attempts a on a.run_id=r.id
         left join nexus_quality_private.assessments q on q.run_id=r.id
         where r.order_id=o.id and a.run_id is null and r.outcome='completed' and r.ended_at is not null and r.reported_m>0
           and not coalesce(r.needs_review,true) and r.integrity_superseded_by is null and r.integrity_dismissed_at is null
           and (q.run_id is null or (q.reported_m=r.reported_m and q.accepted_m=r.reported_m))
           and not exists(select 1 from nexus_quality_private.recovery_jobs k where k.order_id=o.id and k.job_key=lower(trim(r.job_name)))) completed_other
     from nexus_quality_private.recovery_state(o.id) j
   )s
   where o.status in ('ready_to_print','printing') and (p_machine is null or o.machine_id=p_machine)
     and exists(select 1 from nexus_quality_private.recovery_jobs j where j.order_id=o.id)
     and nexus_quality_private.can_manage(o.id)
 )x),'[]'::jsonb);
end$$;
revoke all on function public.dtf_recovery_queue(uuid) from public,anon,authenticated;
grant execute on function public.dtf_recovery_queue(uuid) to authenticated;

-- Existing manual-stock mode deducts the complete billed length at each start. Never
-- permit that path on a recovery order: no duplicate stock debit is introduced.
create function nexus_quality_private.guard_recovery_start() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.status='ready_to_print' and new.status='printing'
 and exists(select 1 from nexus_quality_private.recovery_jobs j where j.order_id=old.id)
 and not coalesce(public.dtf_printexp_counts(new.machine_id),false) then
   raise exception 'الاسترجاع يتطلب خصم PrintExp التلقائي؛ راجع المدير لتجنب خصم الرولو مرتين';
 end if;
 return new;
end$$;
revoke all on function nexus_quality_private.guard_recovery_start() from public,anon,authenticated;
create trigger nexus_recovery_start_guard before update of status on public.dtf_orders for each row execute function nexus_quality_private.guard_recovery_start();
notify pgrst,'reload schema';

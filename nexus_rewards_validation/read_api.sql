-- Read-only client and administrator snapshots; no financial write.
begin;
create function public.dtf_rewards_my_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); cfg nexus_rewards_private.control; c nexus_rewards_private.cycles; s nexus_rewards_private.settings; n bigint;
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and p.role::text='client') then
  raise exception 'Forbidden' using errcode='42501';
 end if;
 select * into cfg from nexus_rewards_private.control where singleton;
 select * into c from nexus_rewards_private.cycles where client_id=u and completed_at is null;
 select * into s from nexus_rewards_private.settings where version=coalesce(c.settings_version,cfg.settings_version);
 select count(*) into n from nexus_rewards_private.order_credits where cycle_id=c.id and reversed_at is null;
 return jsonb_build_object('enabled',cfg.enabled,'target',s.target,'discount_pct',s.discount_pct,'progress',n,'remaining',greatest(s.target-n,0),
 'cycle_no',coalesce(c.cycle_no,(select coalesce(max(cycle_no),0)+1 from nexus_rewards_private.cycles where client_id=u)),
 'credits',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'order_id',r.order_id,'group_id',r.group_id,'amount',r.eligible_amount,'credited_at',r.credited_at) order by r.credited_at,r.id) from nexus_rewards_private.order_credits r where r.cycle_id=c.id and r.reversed_at is null),'[]'::jsonb),
 'coupons',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'code',q.code,'discount_pct',v.discount_pct,'issued_at',q.issued_at,'expires_at',q.expires_at,'opened_at',q.opened_at,'status',case when q.status='available' and q.expires_at<=now() then 'expired' else q.status end) order by q.issued_at desc,q.id) from nexus_rewards_private.coupons q join nexus_rewards_private.settings v on v.version=q.settings_version where q.client_id=u),'[]'::jsonb),
 'cycles',coalesce((select jsonb_agg(jsonb_build_object('cycle_no',z.cycle_no,'completed_at',z.completed_at,'target',v.target) order by z.cycle_no desc) from nexus_rewards_private.cycles z join nexus_rewards_private.settings v on v.version=z.settings_version where z.client_id=u and z.completed_at is not null),'[]'::jsonb));
end $$;
revoke all on function public.dtf_rewards_my_snapshot() from public,anon,authenticated;
grant execute on function public.dtf_rewards_my_snapshot() to authenticated;
create function public.dtf_rewards_admin_summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and p.role::text='admin') then raise exception 'Forbidden' using errcode='42501'; end if;
 return (select jsonb_build_object('enabled',c.enabled,'target',s.target,'discount_pct',s.discount_pct,
 'participants',(select count(distinct client_id) from nexus_rewards_private.cycles),
 'issued',(select count(*) from nexus_rewards_private.coupons),
 'available',(select count(*) from nexus_rewards_private.coupons where status='available' and (expires_at is null or expires_at>now())),
 'used',(select count(*) from nexus_rewards_private.coupons where status='used'),
 'discount_total',(select coalesce(sum(discount_amount),0) from nexus_rewards_private.redemptions where status='used'),
 'review_count',(select count(*) from nexus_rewards_private.audit_log where action='credit_reversed' and details->>'requires_review'='true'))
 from nexus_rewards_private.control c join nexus_rewards_private.settings s on s.version=c.settings_version where c.singleton);
end $$;
revoke all on function public.dtf_rewards_admin_summary() from public,anon,authenticated;
grant execute on function public.dtf_rewards_admin_summary() to authenticated;
commit;

-- Integration into the existing idempotent order submission protocol.
begin;
create function public.dtf_rewards_submit_order(p_order uuid,p_request uuid,p_coupon uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); req nexus_group_private.single_order_requests; o public.dtf_orders;
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and active and role::text='client') then raise exception 'Forbidden' using errcode='42501';end if;
 select * into req from nexus_group_private.single_order_requests where order_id=p_order and request_id=p_request and client_id=u for update;
 if req.order_id is null then raise exception 'Forbidden' using errcode='42501';end if;
 if req.submitted_at is not null then
  if p_coupon is not null and not exists(select 1 from nexus_rewards_private.redemptions where order_id=p_order and client_id=u and coupon_id=p_coupon) then raise exception 'Coupon differs from submitted order' using errcode='22023';end if;
  select * into o from public.dtf_orders where id=p_order and client_id=u;
  return to_jsonb(o);
 end if;
 if p_coupon is not null then perform public.dtf_rewards_reserve(p_order,p_coupon);end if;
 -- Validation of every uploaded file and normal routing remain entirely in the original RPC.
 perform public.dtf_submit_order_v2(p_order,p_request);
 select * into o from public.dtf_orders where id=p_order and client_id=u;
 return to_jsonb(o);
end $$;
revoke all on function public.dtf_rewards_submit_order(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.dtf_rewards_submit_order(uuid,uuid,uuid) to authenticated;
-- Never permit a standalone reservation on an already submitted order via PostgREST.
revoke all on function public.dtf_rewards_reserve(uuid,uuid),public.dtf_rewards_cancel_reservation(uuid) from public,anon,authenticated;
create or replace function public.dtf_rewards_open_coupon(p_coupon uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); q nexus_rewards_private.coupons; first_opened boolean;
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and active and role::text='client') then raise exception 'Forbidden' using errcode='42501';end if;
 select * into q from nexus_rewards_private.coupons where id=p_coupon and client_id=u and status='available' and (expires_at is null or expires_at>now()) for update;
 if not found then raise exception 'Coupon unavailable' using errcode='42501';end if;
 first_opened:=q.opened_at is null;
 if first_opened then
  update nexus_rewards_private.coupons set opened_at=now() where id=q.id returning * into q;
  insert into nexus_rewards_private.audit_log(client_id,actor_id,action,reason,details) values(u,u,'coupon_opened','client_opened',jsonb_build_object('coupon_id',q.id));
 end if;
 return jsonb_build_object('id',q.id,'opened_at',q.opened_at,'code',q.code,'first_opened',first_opened);
end $$;
revoke all on function public.dtf_rewards_open_coupon(uuid) from public,anon,authenticated;
grant execute on function public.dtf_rewards_open_coupon(uuid) to authenticated;
create function public.dtf_rewards_admin_set_enabled(p_enabled boolean,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=nexus_rewards_private.require_admin(); c nexus_rewards_private.control;
begin
 if p_enabled is null or length(trim(coalesce(p_reason,''))) not between 1 and 500 then raise exception 'Reason required' using errcode='22023';end if;
 select * into c from nexus_rewards_private.control where singleton for update;
 if p_enabled and not c.financial_ready then raise exception 'Financial acceptance gate is not approved' using errcode='55000';end if;
 if p_enabled=c.enabled then return c.enabled;end if;
 update nexus_rewards_private.control set enabled=p_enabled,enabled_at=case when p_enabled then coalesce(enabled_at,now()) else enabled_at end where singleton;
 insert into nexus_rewards_private.audit_log(actor_id,action,reason,details) values(u,case when p_enabled then 'program_enabled' else 'program_paused' end,trim(p_reason),jsonb_build_object('previous',c.enabled,'enabled',p_enabled));
 return p_enabled;
end $$;
revoke all on function public.dtf_rewards_admin_set_enabled(boolean,text) from public,anon,authenticated;
grant execute on function public.dtf_rewards_admin_set_enabled(boolean,text) to authenticated;
-- Continue reconciling previously credited orders during a pause; no new rewards while paused.
create or replace function nexus_rewards_private.enqueue() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from nexus_rewards_private.control where singleton and enabled)
 and not exists(select 1 from nexus_rewards_private.order_credits r where r.order_id=new.id or r.group_id in(select m.group_id from nexus_group_private.members m where m.order_id=new.id)) then return null;end if;
 if tg_op='UPDATE' then
   if old.status::text<>'delivered' and new.status::text<>'delivered' then return null;end if;
   if (old.status,old.amount_paid,old.print_amount,old.delivery_fee,old.service_id) is not distinct from
      (new.status,new.amount_paid,new.print_amount,new.delivery_fee,new.service_id) then return null;end if;
 elsif new.status::text<>'delivered' then return null;
 end if;
 insert into nexus_rewards_private.event_queue(order_id) values(new.id)
 on conflict(order_id) do update set queued_at=now(),next_attempt_at=now(),attempts=0,last_error=null;
 return null;
end $$;
revoke all on function nexus_rewards_private.enqueue() from public,anon,authenticated;
create or replace function nexus_rewards_private.process_events(p_limit int default 50) returns int
language plpgsql security invoker set search_path='' as $$
declare e nexus_rewards_private.event_queue; done int:=0; outcome text; who uuid;
begin
 -- Serialize workers; per-client advisory locks remain in reconcile.
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards-worker',0)) then return 0;end if;
 for e in select * from nexus_rewards_private.event_queue where next_attempt_at<=now()
   order by queued_at,order_id limit greatest(1,least(coalesce(p_limit,50),200)) for update skip locked
 loop
  begin
   outcome:=nexus_rewards_private.reconcile(e.order_id);
   if outcome in ('credited','coupon_issued') then
    select client_id into who from public.dtf_orders where id=e.order_id;
    insert into public.dtf_notifications(user_id,order_id,title,body)
     values(who,e.order_id,case when outcome='coupon_issued' then 'تم فتح صندوق المكافآت!' else 'تم تسجيل طلبية جديدة في مسار مكافآتك!' end,
       case when outcome='coupon_issued' then 'لديك مكافأة جديدة في محفظتك.' else 'أنت الآن أقرب إلى جائزتك القادمة.' end);
   end if;
   delete from nexus_rewards_private.event_queue where order_id=e.order_id;
   done:=done+1;
  exception when others then
   update nexus_rewards_private.event_queue set attempts=attempts+1,last_error=sqlstate,
     next_attempt_at=now()+pg_catalog.make_interval(mins=>least(60,attempts+1)) where order_id=e.order_id;
  end;
 end loop;
 return done;
end $$;
revoke all on function nexus_rewards_private.process_events(int) from public,anon,authenticated;

create function public.dtf_rewards_historical_preview(p_client uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare cutoff timestamptz; s nexus_rewards_private.settings; singles int; grouped int;
begin
 perform nexus_rewards_private.require_admin();
 if not exists(select 1 from public.dtf_profiles where id=p_client and role::text='client') then raise exception 'Client unavailable' using errcode='22023';end if;
 select coalesce(enabled_at,now()) into cutoff from nexus_rewards_private.control where singleton;
 select * into s from nexus_rewards_private.settings where version=nexus_rewards_private.effective_settings();
 select count(*) into singles from public.dtf_orders o where o.client_id=p_client and o.created_at<cutoff and o.status::text='delivered' and o.print_amount>0 and o.print_amount>=s.minimum_credit and o.amount_paid>=o.print_amount+o.delivery_fee and o.service_id=any(s.services)
 and not exists(select 1 from nexus_group_private.members m where m.order_id=o.id) and not exists(select 1 from nexus_rewards_private.order_credits r where r.order_id=o.id);
 select count(*) into grouped from (
  select g.id from nexus_group_private.groups g join nexus_group_private.members m on m.group_id=g.id join public.dtf_orders o on o.id=m.order_id
  where g.client_id=p_client and g.created_at<cutoff and g.state='delivered' and not exists(select 1 from nexus_rewards_private.order_credits r where r.group_id=g.id)
  group by g.id having bool_and(o.client_id=p_client and o.status::text='delivered' and o.print_amount>0 and o.amount_paid>=o.print_amount+o.delivery_fee and o.service_id=any(s.services)) and sum(o.print_amount)>=s.minimum_credit
 )x;
 return jsonb_build_object('client_id',p_client,'cutoff',cutoff,'single_orders',singles,'grouped_orders',grouped,'eligible_orders',singles+grouped,'automatic_grants',false);
end $$;
revoke all on function public.dtf_rewards_historical_preview(uuid) from public,anon,authenticated;
grant execute on function public.dtf_rewards_historical_preview(uuid) to authenticated;
commit;

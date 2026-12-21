-- Group integration bridge. All commercial gates remain OFF by default.
begin;
alter table nexus_rewards_private.control add column group_ready boolean not null default false;
create or replace function public.dtf_rewards_group_submit(p_group uuid,p_coupon uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();g nexus_group_private.groups;q nexus_rewards_private.coupons;v jsonb;r nexus_rewards_private.group_redemptions;
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and role::text='client' and active) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into g from nexus_group_private.groups where id=p_group and client_id=u for update;
 if g.id is null then raise exception 'Forbidden' using errcode='42501';end if;
 if g.state in ('submitted','delivered') then
  if not exists(select 1 from nexus_rewards_private.group_redemptions where group_id=g.id and coupon_id=p_coupon and client_id=u) then raise exception 'Submitted group has a different coupon' using errcode='22023';end if;
  return nexus_group_private.snapshot(g.id);
 end if;
 if not exists(select 1 from nexus_rewards_private.control where singleton and enabled and financial_ready and group_ready) then raise exception 'Rewards settlement is disabled' using errcode='55000';end if;
 perform 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id order by o.id for update of o;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards:'||u::text,0));
 select * into q from nexus_rewards_private.coupons where id=p_coupon and client_id=u for update;
 if q.id is null then raise exception 'Forbidden' using errcode='42501';end if;
 v:=nexus_rewards_private.group_quote(g.id,q.id,u);
 if not (v->>'eligible')::boolean then raise exception 'Group coupon unavailable: %',v->>'reason' using errcode='22023';end if;
 insert into nexus_rewards_private.group_redemptions(group_id,client_id,coupon_id,base_amount,discount_amount)
 values(g.id,u,q.id,(v->>'base')::numeric,(v->>'discount')::numeric) returning * into r;
 update nexus_rewards_private.coupons set status='reserved' where id=q.id;
 insert into nexus_rewards_private.audit_log(client_id,actor_id,action,reason,details) values(u,u,'group_coupon_reserved','client_opt_in',jsonb_build_object('group_id',g.id,'redemption_id',r.id,'coupon_id',q.id));
 -- Existing RPC performs file validation and submits every service; any error rolls back reservation.
 return public.dtf_group_submit(g.id);
end $$;
CREATE OR REPLACE FUNCTION nexus_rewards_private.net_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r nexus_rewards_private.redemptions; q nexus_rewards_private.coupons; s nexus_rewards_private.settings;
 gross numeric; discount numeric; explicit_price boolean:=new.reward_reprice<>old.reward_reprice;
begin
 if exists(select 1 from nexus_rewards_private.group_allocations a join nexus_rewards_private.group_redemptions g on g.id=a.redemption_id where a.order_id=new.id and g.status in ('allocated','used')) then return new;end if;
 if new.status::text in ('cancelled','rejected') then
  if old.reward_gross_amount is not null and exists(select 1 from public.dtf_invoice_orders io join public.dtf_invoices i on i.id=io.invoice_id where io.order_id=old.id and i.status::text='locked') then raise exception 'Locked reward invoice requires an accounting correction' using errcode='55000';end if;
  if explicit_price then new.print_amount:=new.reward_gross_amount;
  elsif old.reward_gross_amount is not null then new.print_amount:=old.reward_gross_amount;end if;
  new.reward_gross_amount:=null;new.reward_discount_amount:=0;return new;
 end if;
 select * into r from nexus_rewards_private.redemptions where order_id=new.id and status in ('reserved','used') for update;
 if r.id is null then
  if old.reward_gross_amount is not null then
   if explicit_price then new.print_amount:=new.reward_gross_amount+coalesce(new.cut_fee_applied,0);
   else new.print_amount:=old.reward_gross_amount+coalesce(new.cut_fee_applied,0)-coalesce(old.cut_fee_applied,0);end if;
  end if;
  new.reward_gross_amount:=null;new.reward_discount_amount:=0;return new;
 end if;
 select * into q from nexus_rewards_private.coupons where id=r.coupon_id;
 select * into s from nexus_rewards_private.settings where version=q.settings_version;
 if old.reward_gross_amount is null then gross:=new.print_amount;
 elsif explicit_price then gross:=new.reward_gross_amount+coalesce(new.cut_fee_applied,0);
 else gross:=old.reward_gross_amount+coalesce(new.cut_fee_applied,0)-coalesce(old.cut_fee_applied,0);end if;
 if gross is null or gross<0 then raise exception 'Invalid reward gross price' using errcode='22023';end if;
 discount:=case when gross>=s.minimum_use and new.service_id=any(s.services) then nexus_rewards_private.discount(gross,s.discount_pct,s.discount_cap) else 0 end;
 if old.reward_gross_amount is not null and (gross is distinct from old.reward_gross_amount or discount is distinct from old.reward_discount_amount or new.delivery_fee is distinct from old.delivery_fee)
  and exists(select 1 from public.dtf_invoice_orders io join public.dtf_invoices i on i.id=io.invoice_id where io.order_id=old.id and i.status::text='locked') then
  raise exception 'Locked reward invoice requires an accounting correction' using errcode='55000';
 end if;
 if r.status='used' and (gross is distinct from r.base_amount or discount is distinct from r.discount_amount) then
  raise exception 'Settled reward price requires accounting review' using errcode='55000';
 end if;
 if old.amount_paid>0 and (gross is distinct from old.reward_gross_amount or discount is distinct from old.reward_discount_amount) then
  raise exception 'Paid reward price requires accounting review' using errcode='55000';
 end if;
 if coalesce(new.amount_paid,0)>gross-discount+coalesce(new.delivery_fee,0)+0.001 then
  raise exception 'Payment exceeds discounted amount' using errcode='22023';
 end if;
 new.reward_gross_amount:=gross;new.reward_discount_amount:=discount;new.print_amount:=gross-discount;
 -- If final price fails the minimum, release in the AFTER trigger; net is already gross.
 if r.status='reserved' and discount=0 and new.status::text in ('printed','ready_pickup','shipped','delivered') then
  new.reward_gross_amount:=null;
 end if;
 return new;
end $function$
;
create or replace function nexus_rewards_private.group_price_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare r nexus_rewards_private.group_redemptions;a nexus_rewards_private.group_allocations;
begin
 select x.* into r from nexus_rewards_private.group_redemptions x join nexus_group_private.members m on m.group_id=x.group_id where m.order_id=new.id and x.status in ('reserved','allocated','used');
 if r.id is null then return new;end if;
 if r.status='reserved' then
  if coalesce(new.amount_paid,0)<>coalesce(old.amount_paid,0) or new.status::text='delivered' then raise exception 'Group reward awaiting final price' using errcode='55000';end if;
  return new;
 end if;
 select * into a from nexus_rewards_private.group_allocations where order_id=new.id;
 if a.order_id is null then
  if new.status::text not in ('ready_pickup','delivered') or new.print_amount is distinct from old.print_amount or new.service_id is distinct from old.service_id or new.delivery_fee is distinct from old.delivery_fee or new.cut_fee_applied is distinct from old.cut_fee_applied then raise exception 'Allocated group requires accounting review' using errcode='55000';end if;
  return new;
 end if;
 if new.status::text not in ('ready_pickup','delivered') or new.service_id is distinct from old.service_id or new.delivery_fee is distinct from old.delivery_fee or new.cut_fee_applied is distinct from old.cut_fee_applied then raise exception 'Allocated group price requires accounting review' using errcode='55000';end if;
 if old.reward_gross_amount is not null and (new.reward_reprice<>old.reward_reprice or new.print_amount is distinct from old.print_amount) then raise exception 'Allocated group price is locked' using errcode='55000';end if;
 if coalesce(new.amount_paid,0)>a.gross-a.discount+coalesce(new.delivery_fee,0)+0.001 then raise exception 'Payment exceeds discounted total' using errcode='22023';end if;
 new.reward_gross_amount:=a.gross;new.reward_discount_amount:=a.discount;new.print_amount:=a.gross-a.discount;
 return new;
end $$;
CREATE OR REPLACE FUNCTION public.dtf_rewards_admin_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and p.role::text='admin') then raise exception 'Forbidden' using errcode='42501'; end if;
 return (select jsonb_build_object('enabled',c.enabled,'financial_ready',c.financial_ready,'group_ready',c.group_ready,'target',s.target,'discount_pct',s.discount_pct,
 'participants',(select count(distinct client_id) from nexus_rewards_private.cycles),
 'issued',(select count(*) from nexus_rewards_private.coupons),
 'available',(select count(*) from nexus_rewards_private.coupons where status='available' and (expires_at is null or expires_at>now())),
 'used',(select count(*) from nexus_rewards_private.coupons where status='used'),
 'discount_total',((select coalesce(sum(discount_amount),0) from nexus_rewards_private.redemptions where status='used')+(select coalesce(sum(discount_amount),0) from nexus_rewards_private.group_redemptions where status='used')),
 'review_count',(select count(*) from nexus_rewards_private.audit_log where action in ('credit_reversed','redemption_review') and details->>'requires_review'='true'))
 from nexus_rewards_private.control c join nexus_rewards_private.settings s on s.version=nexus_rewards_private.effective_settings() where c.singleton);
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_rewards_my_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); cfg nexus_rewards_private.control; c nexus_rewards_private.cycles; s nexus_rewards_private.settings; n bigint;
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and p.role::text='client') then
  raise exception 'Forbidden' using errcode='42501';
 end if;
 select * into cfg from nexus_rewards_private.control where singleton;
 select * into c from nexus_rewards_private.cycles where client_id=u and completed_at is null;
 select * into s from nexus_rewards_private.settings where version=coalesce(c.settings_version,nexus_rewards_private.effective_settings());
 select count(*) into n from nexus_rewards_private.order_credits where cycle_id=c.id and reversed_at is null;
 return jsonb_build_object('enabled',cfg.enabled,'financial_ready',cfg.financial_ready,'group_ready',cfg.group_ready,'target',s.target,'discount_pct',s.discount_pct,'progress',n,'remaining',greatest(s.target-n,0),
 'cycle_no',coalesce(c.cycle_no,(select coalesce(max(cycle_no),0)+1 from nexus_rewards_private.cycles where client_id=u)),
 'credits',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'order_id',r.order_id,'group_id',r.group_id,'amount',r.eligible_amount,'credited_at',r.credited_at) order by r.credited_at,r.id) from nexus_rewards_private.order_credits r where r.cycle_id=c.id and r.reversed_at is null),'[]'::jsonb),
 'coupons',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'code',case when q.opened_at is not null then q.code end,'minimum_use',v.minimum_use,'discount_cap',v.discount_cap,'services',v.services,'discount_pct',v.discount_pct,'issued_at',q.issued_at,'expires_at',q.expires_at,'opened_at',q.opened_at,'status',case when q.status='available' and q.expires_at<=now() then 'expired' else q.status end) order by q.issued_at desc,q.id) from nexus_rewards_private.coupons q join nexus_rewards_private.settings v on v.version=q.settings_version where q.client_id=u),'[]'::jsonb),
 'cycles',coalesce((select jsonb_agg(jsonb_build_object('cycle_no',z.cycle_no,'completed_at',z.completed_at,'target',v.target) order by z.cycle_no desc) from nexus_rewards_private.cycles z join nexus_rewards_private.settings v on v.version=z.settings_version where z.client_id=u and z.completed_at is not null),'[]'::jsonb));
end $function$
;
CREATE OR REPLACE FUNCTION nexus_group_private.snapshot(p_group uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',g.id,'state',g.state,'code','MG'||(select o.code from nexus_group_private.members m join public.dtf_orders o on o.id=m.order_id where m.group_id=g.id and m.position=1),
 'created_at',g.created_at,'bon_at',g.bon_at,'client_name',p.full_name,'production_ready',g.state='submitted' and bool_and(o.status='ready_pickup'),
 'ready',g.state='submitted' and bool_and(o.status='ready_pickup') and not exists(select 1 from nexus_rewards_private.group_redemptions r where r.group_id=g.id and r.status='reserved'),
 'reward_status',(select r.status from nexus_rewards_private.group_redemptions r where r.group_id=g.id order by r.created_at desc,r.id desc limit 1),
 'reward_discount_amount',coalesce((select r.discount_amount from nexus_rewards_private.group_redemptions r where r.group_id=g.id and r.status in ('allocated','used')),0),
 'reward_estimate',coalesce((select r.discount_amount from nexus_rewards_private.group_redemptions r where r.group_id=g.id and r.status='reserved'),0),
 'total',sum(o.print_amount+o.delivery_fee),'paid',sum(o.amount_paid),'remaining',sum(greatest(o.print_amount+o.delivery_fee-o.amount_paid,0)),
 'orders',jsonb_agg(jsonb_build_object('id',o.id,'code',o.code,'service',o.service_id,'service_name',s.name,'kind',o.order_kind,'status',o.status,'meters',o.billed_meters,'total',o.print_amount+o.delivery_fee,'paid',o.amount_paid,'expected_files',m.expected_files,'uploaded_files',(select count(*) from public.dtf_order_images i where i.order_id=o.id),'position',m.position) order by m.position))
 from nexus_group_private.groups g join public.dtf_profiles p on p.id=g.client_id join nexus_group_private.members m on m.group_id=g.id
 join public.dtf_orders o on o.id=m.order_id left join public.dtf_services s on s.id=o.service_id where g.id=p_group group by g.id,p.full_name
$function$
;
create function nexus_rewards_private.notify_client(p_client uuid,p_order uuid,p_title text,p_body text,p_kind text) returns void
language plpgsql security invoker set search_path='' as $$
begin
 insert into public.dtf_notifications(user_id,order_id,title,body) values(p_client,p_order,p_title,p_body);
 -- The existing targeted push route never includes the customer's data in the FCM payload.
 -- A failure here must not roll back the earned coupon or durable in-app notification.
 begin
  perform nexus_push_private.personal_event(p_client,'client',p_kind);
 exception when others then
  raise warning 'Reward push unavailable (SQLSTATE %)',sqlstate;
 end;
end $$;
revoke all on function nexus_rewards_private.notify_client(uuid,uuid,text,text,text) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION nexus_rewards_private.process_events(p_limit integer DEFAULT 50)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
    perform nexus_rewards_private.notify_client(who,e.order_id,case when outcome='coupon_issued' then 'حصلت على مكافأة جديدة!' else 'تم تسجيل طلبية جديدة في مسار مكافآتك!' end,
       case when outcome='coupon_issued' then 'لديك مكافأة جديدة في محفظتك.' else 'أنت الآن أقرب إلى جائزتك القادمة.' end,
       case when outcome='coupon_issued' then 'reward_earned' else 'reward_progress' end);
   end if;
   delete from nexus_rewards_private.event_queue where order_id=e.order_id;
   done:=done+1;
  exception when others then
   update nexus_rewards_private.event_queue set attempts=attempts+1,last_error=sqlstate,
     next_attempt_at=now()+pg_catalog.make_interval(mins=>least(60,attempts+1)) where order_id=e.order_id;
  end;
 end loop;
 return done;
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_rewards_admin_award(p_request uuid, p_client uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=nexus_rewards_private.require_admin(); a nexus_rewards_private.manual_awards;s nexus_rewards_private.settings;q uuid;
begin
 if p_request is null or p_client is null or length(trim(coalesce(p_reason,''))) not between 1 and 500 then raise exception 'Reason required' using errcode='22023';end if;
 if not exists(select 1 from public.dtf_profiles where id=p_client and active and role::text='client') then raise exception 'Client unavailable' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards:'||p_client::text,0));
 select * into a from nexus_rewards_private.manual_awards where request_id=p_request;
 if a.coupon_id is not null then
  if a.client_id<>p_client or a.actor_id<>u or a.reason<>trim(p_reason) then raise exception 'Request mismatch' using errcode='22023';end if;
  return a.coupon_id;
 end if;
 if not exists(select 1 from nexus_rewards_private.control where singleton and enabled and financial_ready) then raise exception 'Rewards not activated' using errcode='55000';end if;
 select * into s from nexus_rewards_private.settings where version=nexus_rewards_private.effective_settings();
 insert into nexus_rewards_private.coupons(client_id,settings_version,expires_at) values(p_client,s.version,case when s.valid_days is not null then now()+pg_catalog.make_interval(days=>s.valid_days) end) returning id into q;
 insert into nexus_rewards_private.manual_awards(request_id,coupon_id,client_id,actor_id,reason) values(p_request,q,p_client,u,trim(p_reason));
 insert into nexus_rewards_private.audit_log(client_id,actor_id,action,reason,details) values(p_client,u,'manual_award',trim(p_reason),jsonb_build_object('coupon_id',q));
 perform nexus_rewards_private.notify_client(p_client,null,'مكافأة خاصة من الإدارة','لديك مكافأة جديدة في محفظتك.','reward_earned');
 return q;
end $function$
;
create or replace function nexus_rewards_private.process_group_rewards(p_limit int default 10) returns int
language plpgsql security invoker set search_path='' as $$
declare x record; done int:=0; outcome text;
begin
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards-group-worker',0)) then return 0;end if;
 for x in
  select r.group_id,r.client_id from nexus_rewards_private.group_redemptions r join nexus_group_private.groups g on g.id=r.group_id
  where (r.status='reserved' and (g.state='cancelled' or exists(select 1 from nexus_group_private.members m join public.dtf_orders o on o.id=m.order_id where m.group_id=g.id and o.status::text in ('cancelled','rejected')) or (g.state='submitted' and not exists(select 1 from nexus_group_private.members m join public.dtf_orders o on o.id=m.order_id where m.group_id=g.id and o.status::text<>'ready_pickup'))))
  or (r.status='allocated' and g.state='delivered' and not exists(select 1 from nexus_group_private.members m join public.dtf_orders o on o.id=m.order_id where m.group_id=g.id and (o.status::text<>'delivered' or coalesce(o.amount_paid,0)<o.print_amount+coalesce(o.delivery_fee,0))))
  order by r.created_at,r.group_id limit greatest(1,least(coalesce(p_limit,10),20))
 loop
  begin
   outcome:=nexus_rewards_private.finalize_group(x.group_id);
   if outcome='allocated' then
    perform nexus_rewards_private.notify_client(x.client_id,null,'تم تثبيت خصم مكافأتك','تم احتساب الخصم النهائي على طلبيتك متعددة الخدمات.','reward_group_final');
   elsif outcome='released' then
    perform nexus_rewards_private.notify_client(x.client_id,null,'تحديث قسيمة المكافأة','تم إلغاء حجز قسيمة الطلبية المجمعة. راجع محفظة المكافآت.','reward_group_release');
   end if;
   if outcome in ('allocated','released','used') then done:=done+1;end if;
  exception when others then
   insert into nexus_rewards_private.audit_log(client_id,action,reason,details)
   select x.client_id,'redemption_review','group_worker_error',jsonb_build_object('group_id',x.group_id,'sqlstate',sqlstate,'requires_review',true)
   where not exists(select 1 from nexus_rewards_private.audit_log a where a.action='redemption_review' and a.reason='group_worker_error' and a.details->>'group_id'=x.group_id::text and a.created_at>now()-interval '1 hour');
  end;
 end loop;
 return done;
end $$;
create function public.dtf_rewards_admin_release_group(p_group uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=nexus_rewards_private.require_admin();g nexus_group_private.groups;r nexus_rewards_private.group_redemptions;q nexus_rewards_private.coupons;
begin
 if length(trim(coalesce(p_reason,''))) not between 1 and 500 then raise exception 'Reason required' using errcode='22023';end if;
 select * into g from nexus_group_private.groups where id=p_group for update;
 if g.id is null then raise exception 'Group not found' using errcode='22023';end if;
 perform 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id order by o.id for update of o;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards:'||g.client_id::text,0));
 select * into r from nexus_rewards_private.group_redemptions where group_id=g.id and status in ('reserved','allocated') for update;
 if r.id is null then raise exception 'Group coupon cannot be released' using errcode='55000';end if;
 if g.state='delivered' or exists(select 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id and (coalesce(o.amount_paid,0)>0 or o.status::text='delivered' or exists(select 1 from public.dtf_invoice_orders i where i.order_id=o.id))) then
  raise exception 'Paid or invoiced group requires accounting review' using errcode='55000';
 end if;
 select * into q from nexus_rewards_private.coupons where id=r.coupon_id for update;
 if q.status<>'reserved' then raise exception 'Coupon state invalid' using errcode='55000';end if;
 update nexus_rewards_private.group_redemptions set status='released',finalized_at=now() where id=r.id;
 -- net_price restores the gross from the old order; historic allocations remain for audit.
 update public.dtf_orders o set reward_discount_amount=0 from nexus_rewards_private.group_allocations a where a.redemption_id=r.id and o.id=a.order_id;
 update nexus_rewards_private.coupons set status=case when expires_at<=now() then 'expired' else 'available' end where id=q.id;
 insert into nexus_rewards_private.audit_log(client_id,actor_id,action,reason,details) values(g.client_id,u,'group_coupon_released',trim(p_reason),jsonb_build_object('group_id',g.id,'redemption_id',r.id,'coupon_id',q.id));
 perform nexus_rewards_private.notify_client(g.client_id,null,'تحديث قسيمة المكافأة','تم تحرير قسيمة الطلبية المجمعة. راجع محفظتك.','reward_group_release');
 return nexus_group_private.snapshot(g.id);
end $$;
revoke all on function public.dtf_rewards_admin_release_group(uuid,text) from public,anon,authenticated;
grant execute on function public.dtf_rewards_admin_release_group(uuid,text) to authenticated;
commit;

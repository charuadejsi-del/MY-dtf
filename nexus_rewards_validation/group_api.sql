-- Group checkout candidate: one coupon per group, allocate at final ready-to-pickup
-- prices before any payment/invoice. No changes to ordinary groups or single checkout.
begin;
create table nexus_rewards_private.group_redemptions(
 id uuid primary key default gen_random_uuid(), group_id uuid not null references nexus_group_private.groups(id),
 client_id uuid not null, coupon_id uuid not null,
 status text not null default 'reserved' check(status in ('reserved','allocated','used','released')),
 base_amount numeric not null default 0 check(base_amount>=0),
 discount_amount numeric not null default 0 check(discount_amount between 0 and base_amount),
 created_at timestamptz not null default now(),finalized_at timestamptz,
 foreign key(coupon_id,client_id) references nexus_rewards_private.coupons(id,client_id)
);
create unique index reward_group_once on nexus_rewards_private.group_redemptions(group_id) where status in ('reserved','allocated','used');
create unique index reward_group_coupon_once on nexus_rewards_private.group_redemptions(coupon_id) where status in ('reserved','allocated','used');
create table nexus_rewards_private.group_allocations(
 order_id uuid primary key references public.dtf_orders(id),
 redemption_id uuid not null references nexus_rewards_private.group_redemptions(id),
 gross numeric not null check(gross>0), discount numeric not null check(discount between 0 and gross)
);
alter table nexus_rewards_private.group_redemptions enable row level security;
alter table nexus_rewards_private.group_allocations enable row level security;
revoke all on nexus_rewards_private.group_redemptions,nexus_rewards_private.group_allocations from public,anon,authenticated;
-- Distribution by cumulative rounding preserves the exact global discount and cap.
create function nexus_rewards_private.group_distribution(p_lines jsonb,p_pct numeric,p_cap numeric,p_min numeric)
returns table(order_id uuid,gross numeric,discount numeric) language sql immutable set search_path='' as $$
 with lines as (
  select (x->>'id')::uuid id,(x->>'gross')::numeric amount
  from jsonb_array_elements(p_lines) x where (x->>'gross')::numeric>0
 ), running as (
  select id,amount,sum(amount) over() total,sum(amount) over(order by id) cum from lines
 ), targets as (
  select *,case when total>=p_min then nexus_rewards_private.discount(total,p_pct,p_cap) else 0 end reduction from running
 )
 select id,amount,round(reduction*cum/total,2)-round(reduction*(cum-amount)/total,2)
 from targets order by id
$$;
revoke all on function nexus_rewards_private.group_distribution(jsonb,numeric,numeric,numeric) from public,anon,authenticated;
create function nexus_rewards_private.group_quote(p_group uuid,p_coupon uuid,p_client uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare g nexus_group_private.groups;q nexus_rewards_private.coupons;s nexus_rewards_private.settings; base numeric; reduction numeric; why text;
begin
 select * into g from nexus_group_private.groups where id=p_group and client_id=p_client;
 select * into q from nexus_rewards_private.coupons where id=p_coupon and client_id=p_client;
 if g.id is null or q.id is null then raise exception 'Forbidden' using errcode='42501';end if;
 select * into s from nexus_rewards_private.settings where version=q.settings_version;
 select coalesce(sum(o.print_amount),0) into base from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id and o.service_id=any(s.services);
 if g.state<>'draft' then why:='group_not_draft';
 elsif q.status<>'available' or q.opened_at is null or (q.expires_at is not null and q.expires_at<=now()) then why:='coupon_unavailable';
 elsif exists(select 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id and (o.client_id<>p_client or o.status::text<>'new' or o.order_source<>'app' or o.order_type<>'print' or coalesce(o.amount_paid,0)>0 or exists(select 1 from public.dtf_invoice_orders io where io.order_id=o.id))) then why:='group_ineligible';
 elsif base<s.minimum_use or base<=0 then why:='minimum_not_met';end if;
 reduction:=case when why is null then nexus_rewards_private.discount(base,s.discount_pct,s.discount_cap) else 0 end;
 if coalesce(reduction,0)<=0 and why is null then why:='zero_discount';end if;
 return jsonb_build_object('eligible',why is null,'reason',why,'base',base,'discount',coalesce(reduction,0),'finalized',false);
end $$;
revoke all on function nexus_rewards_private.group_quote(uuid,uuid,uuid) from public,anon,authenticated;
create function public.dtf_rewards_group_quote(p_group uuid,p_coupon uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and role::text='client' and active) then raise exception 'Forbidden' using errcode='42501';end if;
 return nexus_rewards_private.group_quote(p_group,p_coupon,u);
end $$;
revoke all on function public.dtf_rewards_group_quote(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dtf_rewards_group_quote(uuid,uuid) to authenticated;
create function public.dtf_rewards_group_submit(p_group uuid,p_coupon uuid) returns jsonb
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
 if not exists(select 1 from nexus_rewards_private.control where singleton and enabled and financial_ready) then raise exception 'Rewards settlement is disabled' using errcode='55000';end if;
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
revoke all on function public.dtf_rewards_group_submit(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dtf_rewards_group_submit(uuid,uuid) to authenticated;
CREATE OR REPLACE FUNCTION nexus_rewards_private.net_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r nexus_rewards_private.redemptions; q nexus_rewards_private.coupons; s nexus_rewards_private.settings;
 gross numeric; discount numeric; explicit_price boolean:=new.reward_reprice<>old.reward_reprice;
begin
 if exists(select 1 from nexus_rewards_private.group_allocations a where a.order_id=new.id) then return new;end if;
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
-- All allocations are immutable after finalization. Apply using existing gross/net columns,
-- including existing invoice/shipping breakdown. Only discount-bearing members carry gross.
create function nexus_rewards_private.group_price_guard() returns trigger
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
  if new.status::text in ('cancelled','rejected') then raise exception 'Allocated group requires accounting review' using errcode='55000';end if;
  return new;
 end if;
 if new.status::text not in ('ready_pickup','delivered') or new.service_id is distinct from old.service_id or new.delivery_fee is distinct from old.delivery_fee or new.cut_fee_applied is distinct from old.cut_fee_applied then raise exception 'Allocated group price requires accounting review' using errcode='55000';end if;
 if old.reward_gross_amount is not null and (new.reward_reprice<>old.reward_reprice or new.print_amount is distinct from old.print_amount) then raise exception 'Allocated group price is locked' using errcode='55000';end if;
 if coalesce(new.amount_paid,0)>a.gross-a.discount+coalesce(new.delivery_fee,0)+0.001 then raise exception 'Payment exceeds discounted total' using errcode='22023';end if;
 new.reward_gross_amount:=a.gross;new.reward_discount_amount:=a.discount;new.print_amount:=a.gross-a.discount;
 return new;
end $$;
revoke all on function nexus_rewards_private.group_price_guard() from public,anon,authenticated;
create trigger zzzz_zzzz_reward_group_guard before update on public.dtf_orders for each row execute function nexus_rewards_private.group_price_guard();
create function nexus_rewards_private.group_invoice_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from nexus_rewards_private.group_redemptions r join nexus_group_private.members m on m.group_id=r.group_id where m.order_id=new.order_id and r.status='reserved') then raise exception 'Group reward awaiting final price' using errcode='55000';end if;
 return new;
end $$;
revoke all on function nexus_rewards_private.group_invoice_guard() from public,anon,authenticated;
create trigger nexus_rewards_group_invoice_guard before insert or update on public.dtf_invoice_orders for each row execute function nexus_rewards_private.group_invoice_guard();
create function nexus_rewards_private.finalize_group(p_group uuid) returns text
language plpgsql security invoker set search_path='' as $$
declare g nexus_group_private.groups;r nexus_rewards_private.group_redemptions;q nexus_rewards_private.coupons;s nexus_rewards_private.settings;
 lines jsonb;base numeric;reduction numeric;
begin
 select * into g from nexus_group_private.groups where id=p_group for update;
 if g.id is null then return 'missing';end if;
 perform 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id order by o.id for update of o;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards:'||g.client_id::text,0));
 select * into r from nexus_rewards_private.group_redemptions where group_id=g.id and status in ('reserved','allocated','used') for update;
 if r.id is null then return 'missing';end if;
 if r.status='used' then return 'used';end if;
 select * into q from nexus_rewards_private.coupons where id=r.coupon_id for update;
 if q.status<>'reserved' then raise exception 'Group coupon state invalid';end if;
 if r.status='allocated' then
  if g.state='delivered' and not exists(select 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id and (o.status::text<>'delivered' or coalesce(o.amount_paid,0)<o.print_amount+coalesce(o.delivery_fee,0))) then
   update nexus_rewards_private.group_redemptions set status='used' where id=r.id;
   update nexus_rewards_private.coupons set status='used' where id=q.id;
   insert into nexus_rewards_private.audit_log(client_id,action,reason,details) values(g.client_id,'group_coupon_used','delivered_and_paid',jsonb_build_object('group_id',g.id,'discount',r.discount_amount));
   return 'used';
  end if;
  return 'allocated';
 end if;
 if g.state='cancelled' or exists(select 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id and o.status::text in ('cancelled','rejected')) then
  update nexus_rewards_private.group_redemptions set status='released',finalized_at=now() where id=r.id;
  update nexus_rewards_private.coupons set status=case when expires_at<=now() then 'expired' else 'available' end where id=q.id;
  insert into nexus_rewards_private.audit_log(client_id,action,reason,details) values(g.client_id,'group_coupon_released','group_cancelled',jsonb_build_object('group_id',g.id));
  return 'released';
 end if;
 if g.state<>'submitted' or exists(select 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id and o.status::text<>'ready_pickup') then return 'waiting';end if;
 if exists(select 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id and (coalesce(o.amount_paid,0)>0 or exists(select 1 from public.dtf_invoice_orders io where io.order_id=o.id))) then raise exception 'Group already paid or invoiced' using errcode='55000';end if;
 select * into s from nexus_rewards_private.settings where version=q.settings_version;
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'gross',o.print_amount)),'[]'),coalesce(sum(o.print_amount),0) into lines,base from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id and o.service_id=any(s.services) and o.print_amount>0;
 reduction:=case when base>=s.minimum_use then nexus_rewards_private.discount(base,s.discount_pct,s.discount_cap) else 0 end;
 if coalesce(reduction,0)<=0 then
  update nexus_rewards_private.group_redemptions set status='released',base_amount=base,discount_amount=0,finalized_at=now() where id=r.id;
  update nexus_rewards_private.coupons set status=case when expires_at<=now() then 'expired' else 'available' end where id=q.id;
  insert into nexus_rewards_private.audit_log(client_id,action,reason,details) values(g.client_id,'group_coupon_released','final_minimum_not_met',jsonb_build_object('group_id',g.id));
  return 'released';
 end if;
 insert into nexus_rewards_private.group_allocations(order_id,redemption_id,gross,discount)
 select d.order_id,r.id,d.gross,d.discount from nexus_rewards_private.group_distribution(lines,s.discount_pct,s.discount_cap,s.minimum_use) d where d.discount>0;
 if (select coalesce(sum(discount),0) from nexus_rewards_private.group_allocations where redemption_id=r.id)<>reduction then raise exception 'Group discount distribution mismatch';end if;
 update nexus_rewards_private.group_redemptions set status='allocated',base_amount=base,discount_amount=reduction,finalized_at=now() where id=r.id;
 update public.dtf_orders o set reward_gross_amount=a.gross,reward_discount_amount=a.discount from nexus_rewards_private.group_allocations a where a.redemption_id=r.id and o.id=a.order_id;
 insert into nexus_rewards_private.audit_log(client_id,action,reason,details) values(g.client_id,'group_coupon_allocated','final_price',jsonb_build_object('group_id',g.id,'base',base,'discount',reduction));
 return 'allocated';
end $$;
revoke all on function nexus_rewards_private.finalize_group(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.dtf_rewards_admin_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and p.role::text='admin') then raise exception 'Forbidden' using errcode='42501'; end if;
 return (select jsonb_build_object('enabled',c.enabled,'financial_ready',c.financial_ready,'target',s.target,'discount_pct',s.discount_pct,
 'participants',(select count(distinct client_id) from nexus_rewards_private.cycles),
 'issued',(select count(*) from nexus_rewards_private.coupons),
 'available',(select count(*) from nexus_rewards_private.coupons where status='available' and (expires_at is null or expires_at>now())),
 'used',(select count(*) from nexus_rewards_private.coupons where status='used'),
 'discount_total',((select coalesce(sum(discount_amount),0) from nexus_rewards_private.redemptions where status='used')+(select coalesce(sum(discount_amount),0) from nexus_rewards_private.group_redemptions where status='used')),
 'review_count',(select count(*) from nexus_rewards_private.audit_log where action in ('credit_reversed','redemption_review') and details->>'requires_review'='true'))
 from nexus_rewards_private.control c join nexus_rewards_private.settings s on s.version=nexus_rewards_private.effective_settings() where c.singleton);
end $function$
;
-- Worker is deliberately not scheduled on production until this candidate is validated.
create function nexus_rewards_private.process_group_rewards(p_limit int default 10) returns int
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
    insert into public.dtf_notifications(user_id,title,body) values(x.client_id,'تم تثبيت خصم مكافأتك','تم احتساب الخصم النهائي على طلبيتك متعددة الخدمات.');
   elsif outcome='released' then
    insert into public.dtf_notifications(user_id,title,body) values(x.client_id,'تحديث قسيمة المكافأة','تم إلغاء حجز قسيمة الطلبية المجمعة. راجع محفظة المكافآت.');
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
revoke all on function nexus_rewards_private.process_group_rewards(int) from public,anon,authenticated;
-- Explicitly flag refunds of an allocated/used group; never mint a replacement coupon.
create function nexus_rewards_private.group_payment_review() returns trigger language plpgsql security definer set search_path='' as $$
declare r nexus_rewards_private.group_redemptions;
begin
 if new.amount_paid<old.amount_paid then
  select x.* into r from nexus_rewards_private.group_redemptions x join nexus_group_private.members m on m.group_id=x.group_id where m.order_id=new.id and x.status in ('allocated','used');
  if r.id is not null then insert into nexus_rewards_private.audit_log(client_id,action,reason,details) values(r.client_id,'redemption_review','group_payment_reversed',jsonb_build_object('group_id',r.group_id,'order_id',new.id,'requires_review',true));end if;
 end if;
 return null;
end $$;
revoke all on function nexus_rewards_private.group_payment_review() from public,anon,authenticated;
create trigger nexus_rewards_group_payment_review after update of amount_paid on public.dtf_orders for each row when(old.amount_paid>new.amount_paid) execute function nexus_rewards_private.group_payment_review();

commit;

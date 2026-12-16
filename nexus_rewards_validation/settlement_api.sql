-- Financial integration candidate. Validate against full ERP before activation.
-- Legacy print_amount remains the net collectible print price. Gross and reward discount
-- are recorded separately. Delivery fees and payment records are never overwritten.
begin;
alter table public.dtf_orders
 add column reward_gross_amount numeric,
 add column reward_discount_amount numeric not null default 0,
 add column reward_reprice bigint not null default 0,
 add constraint dtf_reward_price_consistency check(
  (reward_gross_amount is null and reward_discount_amount=0)
  or (reward_gross_amount is not null and reward_discount_amount between 0 and reward_gross_amount and print_amount=reward_gross_amount-reward_discount_amount)
 );
create or replace function nexus_rewards_private.quote(p_order uuid,p_coupon uuid,p_client uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare o public.dtf_orders; q nexus_rewards_private.coupons; s nexus_rewards_private.settings; gross numeric; amount numeric; why text;
begin
 select * into o from public.dtf_orders where id=p_order and client_id=p_client;
 select * into q from nexus_rewards_private.coupons where id=p_coupon and client_id=p_client;
 if o.id is null or q.id is null then raise exception 'Forbidden' using errcode='42501'; end if;
 select * into s from nexus_rewards_private.settings where version=q.settings_version;
 gross:=coalesce(o.reward_gross_amount,o.print_amount,0);
 if q.status not in ('available','reserved') then why:='coupon_unavailable';
 elsif q.status='available' and q.expires_at is not null and q.expires_at<=now() then why:='expired';
 elsif o.status::text in ('cancelled','rejected','delivered','shipped') then why:='order_closed';
 elsif o.order_source<>'app' or o.order_type<>'print' then why:='unsupported_order';
 elsif exists(select 1 from nexus_group_private.members where order_id=o.id) then why:='group_requires_allocation';
 elsif coalesce(o.amount_paid,0)>0 then why:='already_paid';
 elsif exists(select 1 from public.dtf_invoice_orders where order_id=o.id) then why:='invoice_already_created';
 elsif not (o.service_id=any(s.services)) then why:='service_not_eligible';
 elsif gross<s.minimum_use or gross<=0 then why:='minimum_not_met';
 elsif q.status='reserved' and not exists(select 1 from nexus_rewards_private.redemptions where coupon_id=q.id and order_id=o.id and status='reserved') then why:='coupon_reserved_elsewhere';
 elsif exists(select 1 from nexus_rewards_private.redemptions where order_id=o.id and coupon_id<>q.id and status in ('reserved','used')) then why:='order_has_coupon';
 end if;
 amount:=case when why is null then nexus_rewards_private.discount(gross,s.discount_pct,s.discount_cap) else 0 end;
 if coalesce(amount,0)<=0 and why is null then why:='zero_discount';end if;
 return jsonb_build_object('eligible',why is null,'reason',why,'order_id',o.id,'coupon_id',q.id,'gross',gross,
  'discount_pct',s.discount_pct,'discount',coalesce(amount,0),'net_print',gross-coalesce(amount,0),
  'delivery_fee',o.delivery_fee,'total',gross-coalesce(amount,0)+coalesce(o.delivery_fee,0),'settled',false);
end $$;
revoke all on function nexus_rewards_private.quote(uuid,uuid,uuid) from public,anon,authenticated;

-- UPDATE OF detects an explicit price calculation even if its value equals the old net.
create function nexus_rewards_private.capture_price_input() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.reward_gross_amount is not null then
  new.reward_gross_amount:=new.print_amount;
  new.reward_reprice:=old.reward_reprice+1;
 end if;
 return new;
end $$;
revoke all on function nexus_rewards_private.capture_price_input() from public,anon,authenticated;
create trigger aa_nexus_reward_price_input before update of print_amount on public.dtf_orders
 for each row when (old.reward_gross_amount is not null) execute function nexus_rewards_private.capture_price_input();
-- Alphabetically AFTER the existing zzzz_zz_cut_fee trigger. It leaves every ordinary
-- order unchanged and calculates a reserved order's net from its canonical gross.
create function nexus_rewards_private.net_price() returns trigger
language plpgsql security definer set search_path='' as $$
declare r nexus_rewards_private.redemptions; q nexus_rewards_private.coupons; s nexus_rewards_private.settings;
 gross numeric; discount numeric; explicit_price boolean:=new.reward_reprice<>old.reward_reprice;
begin
 if new.status::text in ('cancelled','rejected') then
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
end $$;
revoke all on function nexus_rewards_private.net_price() from public,anon,authenticated;
create trigger zzzz_zzz_nexus_reward_net_price before update on public.dtf_orders
 for each row when (old.reward_gross_amount is not null or new.reward_gross_amount is not null)
 execute function nexus_rewards_private.net_price();
create function nexus_rewards_private.apply_reserved_price() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='reserved' then
  update public.dtf_orders set reward_gross_amount=print_amount where id=new.order_id and client_id=new.client_id and status::text='new' and reward_gross_amount is null;
  if not found then raise exception 'Order cannot accept reward' using errcode='55000';end if;
 end if;
 return null;
end $$;
revoke all on function nexus_rewards_private.apply_reserved_price() from public,anon,authenticated;
create trigger reward_apply_reserved_price after insert on nexus_rewards_private.redemptions
 for each row execute function nexus_rewards_private.apply_reserved_price();
-- Withdrawals restore gross only before payment and before invoice creation. Cancellation
-- after payment is explicitly sent for accounting review, never silently grants a second discount.
create or replace function nexus_rewards_private.release_unsettled(p_order uuid,p_reason text,p_actor uuid default null) returns boolean
language plpgsql security invoker set search_path='' as $$
declare r nexus_rewards_private.redemptions; q nexus_rewards_private.coupons; o public.dtf_orders; review boolean;
begin
 select * into o from public.dtf_orders where id=p_order for update;
 select * into r from nexus_rewards_private.redemptions where order_id=p_order and status='reserved' for update;
 if r.id is null then return false;end if;
 select * into q from nexus_rewards_private.coupons where id=r.coupon_id for update;
 review:=coalesce(o.amount_paid,0)>0 or exists(select 1 from public.dtf_invoice_orders where order_id=o.id);
 if review and o.status::text not in ('cancelled','rejected') then raise exception 'Accounting review required before coupon withdrawal' using errcode='55000';end if;
 update nexus_rewards_private.redemptions set status=case when review then 'revoked' else 'released' end,released_at=now(),release_reason=p_reason where id=r.id;
 update nexus_rewards_private.coupons set status=case when review then 'revoked' when expires_at<=now() then 'expired' else 'available' end where id=q.id and status in ('available','reserved');
 if o.reward_gross_amount is not null and o.status::text not in ('cancelled','rejected') then
  update public.dtf_orders set reward_gross_amount=null where id=o.id;
 end if;
 insert into nexus_rewards_private.audit_log(client_id,actor_id,action,reason,details) values(r.client_id,p_actor,case when review then 'redemption_review' else 'coupon_released' end,p_reason,jsonb_build_object('reservation_id',r.id,'order_id',p_order,'coupon_id',q.id,'requires_review',review));
 return true;
end $$;
revoke all on function nexus_rewards_private.release_unsettled(uuid,text,uuid) from public,anon,authenticated;
drop trigger nexus_rewards_release_on_cancel on public.dtf_orders;
create function nexus_rewards_private.reconcile_settlement() returns trigger
language plpgsql security definer set search_path='' as $$
declare r nexus_rewards_private.redemptions; terminal boolean:=new.status::text in ('cancelled','rejected');
begin
 select * into r from nexus_rewards_private.redemptions where order_id=new.id and status in ('reserved','used') for update;
 if r.id is null then return null;end if;
 if terminal then
  if r.status='reserved' then
   perform nexus_rewards_private.release_unsettled(new.id,'order_cancelled',null);
  elsif new.status is distinct from old.status then
   insert into nexus_rewards_private.audit_log(client_id,action,reason,details) values(r.client_id,'redemption_review','used_order_cancelled',jsonb_build_object('reservation_id',r.id,'order_id',new.id,'requires_review',true));
  end if;
  return null;
 end if;
 if r.status='used' then
  if new.amount_paid<old.amount_paid then insert into nexus_rewards_private.audit_log(client_id,action,reason,details) values(r.client_id,'redemption_review','payment_reversed',jsonb_build_object('reservation_id',r.id,'order_id',new.id,'requires_review',true));end if;
  return null;
 end if;
 if new.reward_gross_amount is null then
  if old.reward_gross_amount is not null and new.status::text in ('printed','ready_pickup','shipped','delivered') and new.reward_discount_amount=0 then
   perform nexus_rewards_private.release_unsettled(new.id,'final_minimum_not_met',null);
  end if;
  return null;
 end if;
 update nexus_rewards_private.redemptions set base_amount=new.reward_gross_amount,discount_amount=new.reward_discount_amount where id=r.id;
 if new.status::text='delivered' and new.reward_discount_amount>0 and new.amount_paid>=new.print_amount+new.delivery_fee then
  update nexus_rewards_private.redemptions set status='used' where id=r.id;
  update nexus_rewards_private.coupons set status='used' where id=r.coupon_id and status='reserved';
  insert into nexus_rewards_private.audit_log(client_id,action,reason,details) values(r.client_id,'coupon_used','delivered_and_paid',jsonb_build_object('reservation_id',r.id,'order_id',new.id,'gross',new.reward_gross_amount,'discount',new.reward_discount_amount,'net',new.print_amount));
 end if;
 return null;
end $$;
revoke all on function nexus_rewards_private.reconcile_settlement() from public,anon,authenticated;
create trigger nexus_rewards_settle_after_order after update on public.dtf_orders
 for each row when (old.reward_gross_amount is not null or new.reward_gross_amount is not null)
 execute function nexus_rewards_private.reconcile_settlement();
commit;

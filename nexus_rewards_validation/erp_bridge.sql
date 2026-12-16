-- Preserve the ERP's existing invoice, tax and delivery calculations, adding gross/discount breakdown.
begin;
CREATE OR REPLACE FUNCTION public.dtf_invoice_detail(p_inv uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare i dtf_invoices; c dtf_profiles; rows jsonb; lines jsonb; sub numeric; lsum numeric; base numeric; tva numeric; paid numeric;
begin
  if not dtf_is_staff_admin() then raise exception 'الفواتير خاصة بالمدير والمسيّر'; end if;
  select * into i from dtf_invoices where id = p_inv; if not found then raise exception 'فاتورة غير موجودة'; end if;
  select * into c from dtf_profiles where id = i.client_id;
  select coalesce(jsonb_agg(r order by (r->>'created_at')), '[]'::jsonb) into rows from (
    select jsonb_build_object('order_id', o.id, 'code', o.code, 'created_at', o.created_at, 'status', o.status, 'service', (select name from dtf_services where id = o.service_id),
      'meters', coalesce(o.billed_meters, round(coalesce(o.final_length_cm, o.estimated_length_cm, 0) / 100, 2)),
      'price_per_meter', o.price_per_meter, 'print_amount', coalesce(o.print_amount, 0), 'gross_print_amount', coalesce(o.reward_gross_amount,o.print_amount,0), 'reward_discount_amount', coalesce(o.reward_discount_amount,0), 'delivery_fee', coalesce(o.delivery_fee, 0),
      'amount', case when x.free_redo then 0 else coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0) end,
      'paid', coalesce(o.amount_paid, 0), 'free_redo', x.free_redo,
      'files', (select string_agg(coalesce(im.file_name, 'ملف'), ' · ' order by im.created_at) from dtf_order_images im where im.order_id = o.id),
      'duplicate', exists (select 1 from dtf_invoice_orders y join dtf_orders o2 on o2.id = y.order_id
                           where y.invoice_id = i.id and o2.id <> o.id and dtf_order_fingerprint(o2.id) = dtf_order_fingerprint(o.id)
                             and dtf_order_fingerprint(o.id) not like '#%')) r
    from dtf_invoice_orders x join dtf_orders o on o.id = x.order_id where x.invoice_id = i.id) t;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label, 'amount', amount) order by id), '[]'::jsonb), coalesce(sum(amount), 0)
    into lines, lsum from dtf_invoice_lines where invoice_id = i.id;
  select coalesce(sum((e->>'amount')::numeric), 0), coalesce(sum((e->>'paid')::numeric), 0) into sub, paid from jsonb_array_elements(rows) e;
  base := sub + lsum;
  tva := case when i.tva_enabled then round(base * i.tva_rate / 100, 2) else 0 end;
  return jsonb_build_object('invoice', to_jsonb(i), 'client', jsonb_build_object('id', c.id, 'name', c.full_name, 'client_code', c.client_code, 'phone', c.phone,
      'wilaya', c.wilaya, 'commune', c.commune, 'address', c.address),
    'orders', rows, 'lines', lines,
    'totals', jsonb_build_object('reward_discount_amount', (select coalesce(sum((e->>'reward_discount_amount')::numeric),0) from jsonb_array_elements(rows) e where not (e->>'free_redo')::boolean), 'orders', sub, 'lines', lsum, 'base', base, 'tva', tva, 'total', base + tva, 'paid', paid, 'remaining', greatest(base + tva - paid, 0)),
    'candidates', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'code', o.code, 'created_at', o.created_at, 'status', o.status, 'service', (select name from dtf_services where id = o.service_id),
        'amount', coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0)) order by o.created_at desc)
      from dtf_orders o where o.client_id = i.client_id and o.status not in ('cancelled', 'rejected')
        and not exists (select 1 from dtf_invoice_orders x where x.order_id = o.id)), '[]'::jsonb));
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_ship_fee_for(p_order uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o dtf_orders; s dtf_settings; f numeric;
begin
  select * into o from dtf_orders where id = p_order;
  select * into s from dtf_settings where id = 1;
  if o.id is null or o.delivery_mode = 'pickup' then return 0; end if;
  if coalesce(s.free_ship_min, 0) > 0 and coalesce(o.reward_gross_amount,o.print_amount,0) > s.free_ship_min then return 0; end if;
  f := o.ship_fee;
  if f is null then
    select case when o.delivery_mode = 'stopdesk' then desk else home end into f
      from dtf_ship_communes where wilaya_code = o.ship_wilaya_code and lower(name) = lower(trim(coalesce(o.ship_commune, ''))) limit 1;
  end if;
  if f is null then select case when o.delivery_mode = 'stopdesk' then desk else home end into f from dtf_ship_rates where wilaya_code = o.ship_wilaya_code; end if;
  return coalesce(f, 0);
end $function$
;
create or replace function nexus_rewards_private.net_price() returns trigger
language plpgsql security definer set search_path='' as $$
declare r nexus_rewards_private.redemptions; q nexus_rewards_private.coupons; s nexus_rewards_private.settings;
 gross numeric; discount numeric; explicit_price boolean:=new.reward_reprice<>old.reward_reprice;
begin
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
end $$;
revoke all on function nexus_rewards_private.net_price() from public,anon,authenticated;

create or replace function nexus_rewards_private.release_unsettled(p_order uuid,p_reason text,p_actor uuid default null) returns boolean
language plpgsql security invoker set search_path='' as $$
declare r nexus_rewards_private.redemptions; q nexus_rewards_private.coupons; o public.dtf_orders; review boolean;
begin
 select * into o from public.dtf_orders where id=p_order for update;
 select * into r from nexus_rewards_private.redemptions where order_id=p_order and status='reserved' for update;
 if r.id is null then return false;end if;
 select * into q from nexus_rewards_private.coupons where id=r.coupon_id for update;
 review:=coalesce(o.amount_paid,0)>0 or exists(select 1 from public.dtf_invoice_orders where order_id=o.id);
 if review and p_reason='client_withdrawal' and o.status::text not in ('cancelled','rejected') then raise exception 'Accounting review required before coupon withdrawal' using errcode='55000';end if;
 update nexus_rewards_private.redemptions set status=case when review then 'revoked' else 'released' end,released_at=now(),release_reason=p_reason where id=r.id;
 update nexus_rewards_private.coupons set status=case when review then 'revoked' when expires_at<=now() then 'expired' else 'available' end where id=q.id and status in ('available','reserved');
 if o.reward_gross_amount is not null and o.status::text not in ('cancelled','rejected') then
  update public.dtf_orders set reward_gross_amount=null where id=o.id;
 end if;
 insert into nexus_rewards_private.audit_log(client_id,actor_id,action,reason,details) values(r.client_id,p_actor,case when review then 'redemption_review' else 'coupon_released' end,p_reason,jsonb_build_object('reservation_id',r.id,'order_id',p_order,'coupon_id',q.id,'requires_review',review));
 return true;
end $$;
revoke all on function nexus_rewards_private.release_unsettled(uuid,text,uuid) from public,anon,authenticated;

create function nexus_rewards_private.guard_invoice_reward() returns trigger
language plpgsql security definer set search_path='' as $$
declare o public.dtf_orders;
begin
 select * into o from public.dtf_orders where id=new.order_id for update;
 if o.reward_gross_amount is not null then
  if new.free_redo then raise exception 'A discounted order cannot be marked as a free reprint; accounting review required' using errcode='55000';end if;
  if o.status::text not in ('printed','ready_pickup','shipped','delivered') then raise exception 'Wait for final production price before invoicing a reward order' using errcode='55000';end if;
 end if;
 return new;
end $$;
revoke all on function nexus_rewards_private.guard_invoice_reward() from public,anon,authenticated;
create trigger nexus_rewards_invoice_guard before insert or update of free_redo,order_id on public.dtf_invoice_orders for each row execute function nexus_rewards_private.guard_invoice_reward();
commit;

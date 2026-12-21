-- Stage 3: reservation and final-price quote, NOT a production settlement migration.
-- No writes to dtf_orders.print_amount, payments, or invoices.
begin;
alter table nexus_rewards_private.control add column financial_ready boolean not null default false;
alter table nexus_rewards_private.redemptions add column released_at timestamptz;
alter table nexus_rewards_private.redemptions add column release_reason text;
-- Null cap means unlimited, not NULL result.
create or replace function nexus_rewards_private.discount(p_base numeric,p_pct numeric,p_cap numeric) returns numeric
language sql immutable called on null input set search_path='' as $$
 select case when p_base is null or p_pct is null or p_base<0 or p_pct<=0 or p_pct>100 or (p_cap is not null and p_cap<=0) then null
 else least(p_base,round(p_base*p_pct/100,2),coalesce(p_cap,p_base)) end
$$;
revoke all on function nexus_rewards_private.discount(numeric,numeric,numeric) from public,anon,authenticated;
create function nexus_rewards_private.quote(p_order uuid,p_coupon uuid,p_client uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare o public.dtf_orders; q nexus_rewards_private.coupons; s nexus_rewards_private.settings; gross numeric; amount numeric; why text;
begin
 select * into o from public.dtf_orders where id=p_order and client_id=p_client;
 select * into q from nexus_rewards_private.coupons where id=p_coupon and client_id=p_client;
 if o.id is null or q.id is null then raise exception 'Forbidden' using errcode='42501'; end if;
 select * into s from nexus_rewards_private.settings where version=q.settings_version;
 gross:=coalesce(o.print_amount,0);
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
create function public.dtf_rewards_quote(p_order uuid,p_coupon uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and role::text='client' and active) then raise exception 'Forbidden' using errcode='42501';end if;
 return nexus_rewards_private.quote(p_order,p_coupon,u);
end $$;
revoke all on function public.dtf_rewards_quote(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dtf_rewards_quote(uuid,uuid) to authenticated;
create function public.dtf_rewards_reserve(p_order uuid,p_coupon uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); q nexus_rewards_private.coupons; o public.dtf_orders; preview jsonb; existing uuid;
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and role::text='client' and active) then raise exception 'Forbidden' using errcode='42501';end if;
 if not exists(select 1 from nexus_rewards_private.control where singleton and enabled and financial_ready) then raise exception 'Rewards settlement is disabled' using errcode='55000';end if;
 select * into o from public.dtf_orders where id=p_order and client_id=u for update;
 if o.id is null then raise exception 'Forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards:'||u::text,0));
 select * into q from nexus_rewards_private.coupons where id=p_coupon and client_id=u for update;
 if q.id is null then raise exception 'Forbidden' using errcode='42501';end if;
 select id into existing from nexus_rewards_private.redemptions where order_id=o.id and coupon_id=q.id and status='reserved';
 preview:=nexus_rewards_private.quote(o.id,q.id,u);
 if existing is not null then return preview||jsonb_build_object('reservation_id',existing,'reserved',true);end if;
 if o.status::text<>'new' or not (preview->>'eligible')::boolean then raise exception 'Coupon cannot be reserved: %',coalesce(preview->>'reason','order_not_new') using errcode='22023';end if;
 if q.opened_at is null then raise exception 'Open the reward first' using errcode='22023';end if;
 insert into nexus_rewards_private.redemptions(coupon_id,client_id,order_id,status,base_amount,discount_amount)
 values(q.id,u,o.id,'reserved',(preview->>'gross')::numeric,(preview->>'discount')::numeric) returning id into existing;
 update nexus_rewards_private.coupons set status='reserved' where id=q.id;
 insert into nexus_rewards_private.audit_log(client_id,actor_id,action,reason,details) values(u,u,'coupon_reserved','client_opt_in',jsonb_build_object('reservation_id',existing,'order_id',o.id,'coupon_id',q.id));
 return preview||jsonb_build_object('reservation_id',existing,'reserved',true);
end $$;
revoke all on function public.dtf_rewards_reserve(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dtf_rewards_reserve(uuid,uuid) to authenticated;
-- Release of an UNSETTLED reservation; no refund or change to real prices.
create function nexus_rewards_private.release_unsettled(p_order uuid,p_reason text,p_actor uuid default null) returns boolean
language plpgsql security invoker set search_path='' as $$
declare r nexus_rewards_private.redemptions; q nexus_rewards_private.coupons;
begin
 select * into r from nexus_rewards_private.redemptions where order_id=p_order and status='reserved' for update;
 if r.id is null then return false;end if;
 select * into q from nexus_rewards_private.coupons where id=r.coupon_id for update;
 update nexus_rewards_private.redemptions set status='released',released_at=now(),release_reason=p_reason where id=r.id;
 update nexus_rewards_private.coupons set status=case when expires_at<=now() then 'expired' else 'available' end where id=q.id and status='reserved';
 insert into nexus_rewards_private.audit_log(client_id,actor_id,action,reason,details) values(r.client_id,p_actor,'coupon_released',p_reason,jsonb_build_object('reservation_id',r.id,'order_id',p_order,'coupon_id',q.id));
 return true;
end $$;
revoke all on function nexus_rewards_private.release_unsettled(uuid,text,uuid) from public,anon,authenticated;
create function public.dtf_rewards_cancel_reservation(p_order uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.dtf_orders;
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and role::text='client' and active) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into o from public.dtf_orders where id=p_order and client_id=u for update;
 if o.id is null then raise exception 'Forbidden' using errcode='42501';end if;
 if o.status::text<>'new' then raise exception 'Order no longer editable' using errcode='55000';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards:'||u::text,0));
 return nexus_rewards_private.release_unsettled(o.id,'client_withdrawal',u);
end $$;
revoke all on function public.dtf_rewards_cancel_reservation(uuid) from public,anon,authenticated;
grant execute on function public.dtf_rewards_cancel_reservation(uuid) to authenticated;
create function nexus_rewards_private.release_on_cancel() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status::text in ('cancelled','rejected') and new.status is distinct from old.status then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards:'||new.client_id::text,0));
  perform nexus_rewards_private.release_unsettled(new.id,'order_cancelled',null);
 end if;
 return null;
end $$;
revoke all on function nexus_rewards_private.release_on_cancel() from public,anon,authenticated;
create trigger nexus_rewards_release_on_cancel after update of status on public.dtf_orders for each row execute function nexus_rewards_private.release_on_cancel();
commit;

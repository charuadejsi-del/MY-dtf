-- 043 : livreurs de l'atelier pour certaines wilayas (Alger, Blida) + livraison gratuite au-delà d'un montant (06/12/2026).
alter table public.dtf_settings add column if not exists courier_wilayas int[] not null default '{9,16}';
alter table public.dtf_settings add column if not exists free_ship_min numeric not null default 7000;

-- Prix de livraison encaissé par le livreur de l'atelier : celui de Yalidine pour la commune, 0 si la commande dépasse le seuil.
create or replace function public.dtf_ship_fee_for(p_order uuid)
returns numeric language plpgsql stable security definer set search_path to 'public' as $$
declare o dtf_orders; s dtf_settings; f numeric;
begin
  select * into o from dtf_orders where id = p_order;
  select * into s from dtf_settings where id = 1;
  if o.id is null or o.delivery_mode = 'pickup' then return 0; end if;
  if coalesce(s.free_ship_min, 0) > 0 and coalesce(o.print_amount, 0) > s.free_ship_min then return 0; end if;
  f := o.ship_fee;
  if f is null then
    select case when o.delivery_mode = 'stopdesk' then desk else home end into f
      from dtf_ship_communes where wilaya_code = o.ship_wilaya_code and lower(name) = lower(trim(coalesce(o.ship_commune, ''))) limit 1;
  end if;
  if f is null then select case when o.delivery_mode = 'stopdesk' then desk else home end into f from dtf_ship_rates where wilaya_code = o.ship_wilaya_code; end if;
  return coalesce(f, 0);
end $$;
revoke all on function public.dtf_ship_fee_for(uuid) from public, anon, authenticated;

create or replace function public.dtf_courier_assign(p_order uuid, p_courier uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare o dtf_orders; fee numeric;
begin
  if not dtf_is_staff_admin() then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null then raise exception 'طلبية غير موجودة'; end if;
  if p_courier is null then
    if o.courier_state is distinct from 'assigned' then raise exception 'لا يمكن سحب الطلبية بعد أن استلمها الموزّع'; end if;
    -- Le prix de livraison n'est encaissé par l'atelier que via son livreur (Yalidine l'ajoute elle-même).
    update dtf_orders set courier_id = null, courier_state = null, courier_assigned_at = null, carrier = null,
           delivery_fee = case when (select default_carrier from dtf_ship_config where id = 1) = 'yalidine' then 0 else delivery_fee end
     where id = p_order;
    return dtf_courier_card(p_order);
  end if;
  if not exists (select 1 from dtf_profiles where id = p_courier and role = 'courier' and active) then raise exception 'موزّع غير موجود'; end if;
  if o.delivery_mode = 'pickup' then raise exception 'هذه طلبية استلام من الورشة'; end if;
  if o.delivery_mode = 'stopdesk' then raise exception 'طلبية المكتب (Stop desk) تُرسل عبر شركة التوصيل'; end if;
  if o.tracking_number is not null and o.carrier is distinct from 'livreur' then raise exception 'أُرسلت هذه الطلبية إلى شركة التوصيل'; end if;
  if o.status <> 'printed' or coalesce(o.courier_state, 'failed') not in ('assigned', 'failed') then
    raise exception 'الطلبية يجب أن تكون مطبوعة وغير مسلّمة لموزّع آخر';
  end if;
  fee := case when (select default_carrier from dtf_ship_config where id = 1) = 'yalidine' then dtf_ship_fee_for(p_order) else o.delivery_fee end;
  update dtf_orders set courier_id = p_courier, courier_state = 'assigned', courier_assigned_at = now(),
         courier_picked_at = null, courier_arrived_at = null, courier_done_at = null, carrier = 'livreur', delivery_fee = coalesce(fee, 0)
   where id = p_order;
  insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), o.status, o.status, 'أُسندت للموزّع ' || (select full_name from dtf_profiles where id = p_courier)
    || case when coalesce(fee, 0) > 0 then ' — التوصيل ' || round(fee) || ' دج' else ' — توصيل مجاني' end);
  insert into dtf_notifications (user_id, order_id, title, body)
  values (p_courier, p_order, 'طلبية جديدة للتوصيل #' || o.code, coalesce(o.ship_commune, '') || ' · ' || coalesce(o.ship_name, ''));
  begin perform nexus_push_private.personal_event(p_courier, 'pro', 'courier_task'); exception when others then null; end;
  return dtf_courier_card(p_order);
end $$;

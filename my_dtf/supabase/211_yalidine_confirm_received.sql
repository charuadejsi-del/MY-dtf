-- Yalidine : confirmation MANUELLE de la réception du versement (bouton « استلمت الدفع »).
-- Le suivi automatique ne voit que le statut d'expédition (« Livré ») ; l'admin/gérant confirme
-- ici avoir reçu l'argent chez Yalidine, avec le montant réellement reçu. Idempotent : si le colis
-- est déjà marqué payé (à la main ou par la synchronisation), rien n'est écrit une seconde fois.
create or replace function public.dtf_yalidine_confirm_received(p_order_id uuid, p_amount bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.dtf_orders;
begin
  if not public.dtf_is_staff_admin() then raise exception 'غير مصرّح'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 100000000 then raise exception 'مبلغ غير صالح'; end if;
  select * into o from public.dtf_orders where id=p_order_id for update;
  if not found or o.carrier<>'Yalidine' then raise exception 'طلب غير صالح'; end if;
  if o.ship_paid_at is not null then return jsonb_build_object('already',true); end if;
  if o.ship_status is distinct from 'delivered' then raise exception 'الطرد لم يُسلَّم بعد'; end if;
  if not exists(select 1 from nexus_treasury_private.config) then raise exception 'الخزينة غير مهيأة'; end if;
  perform nexus_treasury_private.post_system(gen_random_uuid(), auth.uid(), 'courier', null, 'reception',
    p_amount*100, 'ياليدين — تحصيل طرد #'||o.code, null, 'yalidine-paid:'||o.id);
  update public.dtf_orders set ship_paid_at=clock_timestamp(), ship_status='paid' where id=p_order_id;
  return jsonb_build_object('ok',true,'amount',p_amount);
end$$;
revoke all on function public.dtf_yalidine_confirm_received(uuid,bigint) from public,anon;
grant execute on function public.dtf_yalidine_confirm_received(uuid,bigint) to authenticated;

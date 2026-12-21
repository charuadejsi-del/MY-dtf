-- 167 — Demande d'arrêt d'impression par le client, arrêt confirmé par l'imprimeur.
-- Le client signale un problème pendant l'impression : l'imprimeur (et admin/gérant) reçoit
-- une alerte, arrête la machine, puis confirme : faute client (mètres imprimés facturés,
-- modifiables) ou faute atelier (0 DA). La commande est alors annulée définitivement.

alter table dtf_orders add column if not exists stop_requested_at timestamptz;
alter table dtf_orders add column if not exists stop_request_reason text;
alter table dtf_orders add column if not exists stop_requested_by uuid;

create or replace function dtf_client_request_stop(p_order uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o dtf_orders; r record; msg text;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if length(trim(coalesce(p_reason, ''))) not between 3 and 1000 then raise exception 'صف المشكل (3 أحرف على الأقل)'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.client_id <> auth.uid() then raise exception 'الطلبية غير موجودة'; end if;
  if o.status <> 'printing' then raise exception 'الطباعة ليست جارية الآن — استعمل الإبلاغ العادي'; end if;
  if o.stop_requested_at is not null then return jsonb_build_object('already', true); end if;
  update dtf_orders set stop_requested_at = now(), stop_request_reason = trim(p_reason), stop_requested_by = auth.uid() where id = p_order;
  insert into dtf_issues (order_id, reported_by, designer_id, printer_id, description)
  values (o.id, auth.uid(), o.designer_id, o.printer_id, 'طلب إيقاف الطباعة: ' || trim(p_reason));
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note)
  values (o.id, auth.uid(), o.status, o.status, 'الزبون طلب إيقاف الطباعة — ' || trim(p_reason));
  msg := 'الزبون يطلب إيقاف طباعة MD' || o.code || ' — ' || trim(p_reason);
  for r in select distinct id from dtf_profiles
           where active and (id = o.printer_id or id = o.designer_id or role in ('admin','manager')) loop
    insert into dtf_notifications(user_id, order_id, title, body) values (r.id, o.id, '⛔ أوقف الطباعة', msg);
    begin perform nexus_push_private.personal_event(r.id, 'pro', 'print_stop'); exception when others then null; end;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- Arrêt confirmé : p_by = 'client' (mètres facturés) ou 'workshop' (0 DA) ; p_meters modifiable.
create or replace function dtf_order_stop_print(p_order uuid, p_by text, p_meters numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o dtf_orders; m numeric; ppm numeric := 0; fee numeric := 0; reason text;
begin
  if (p_by in ('client','workshop')) is not true then raise exception 'حدّد سبب المشكل'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if not dtf_order_cancel_allowed(o) then raise exception 'غير مسموح لك بإيقاف هذه الطلبية'; end if;
  m := coalesce(p_meters, dtf_order_printed_meters(p_order), 0);
  if m < 0 or m > 10000 then raise exception 'عدد أمتار غير صحيح'; end if;
  m := round(m, 2);
  if p_by = 'client' and m > 0 then
    select x.price_per_meter into ppm from dtf_price(100, o.client_id, coalesce(o.service_id, 'dtf')) x;
    fee := round(m * coalesce(ppm, 0));
  end if;
  reason := coalesce(nullif(trim(o.stop_request_reason), ''), 'إيقاف الطباعة');
  update dtf_orders set
    status = 'cancelled', needs_confirmation = false, reject_reason = reason,
    cancel_by = p_by, cancel_reason = reason, cancel_meters = m, cancel_fee = nullif(fee, 0),
    cancelled_at = now(), cancelled_by = auth.uid(),
    print_amount = case when fee > 0 then fee else 0 end, delivery_fee = 0,
    billed_meters = case when fee > 0 then m else billed_meters end
  where id = p_order;
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), o.status, 'cancelled',
          'أُوقفت الطباعة وأُلغيت — ' || case p_by when 'client' then 'المشكل من الزبون' else 'المشكل من الورشة' end
          || ' — ' || m || ' م مطبوعة' || case when fee > 0 then ' — مستحق: ' || fee || ' دج' else '' end);
  insert into dtf_notifications(user_id, order_id, title, body)
  values (o.client_id, p_order, 'أُوقفت طباعة طلبيتك MD' || o.code,
          case when fee > 0 then 'المبلغ المستحق عن ' || m || ' م المطبوعة: ' || fee || ' دج'
               else 'لا يُطلب منك أي مبلغ.' end);
  return jsonb_build_object('status', 'cancelled', 'meters', m, 'price_per_meter', ppm, 'fee', fee);
end $$;

revoke execute on function dtf_client_request_stop(uuid, text), dtf_order_stop_print(uuid, text, numeric) from public, anon;
grant execute on function dtf_client_request_stop(uuid, text), dtf_order_stop_print(uuid, text, numeric) to authenticated;

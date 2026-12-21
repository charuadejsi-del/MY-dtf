-- 169 — Demande d'annulation du client dès que la commande est prise (design, attente, impression),
-- envoyée à la personne qui l'a prise (+ admin/gérant). Signalement normal : notifie aussi l'équipe.

create or replace function dtf_client_request_stop(p_order uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o dtf_orders; r record; msg text; ttl text;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if length(trim(coalesce(p_reason, ''))) not between 3 and 1000 then raise exception 'صف المشكل (3 أحرف على الأقل)'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.client_id <> auth.uid() then raise exception 'الطلبية غير موجودة'; end if;
  if o.status not in ('in_design','ready_to_print','printing') then raise exception 'لا يمكن طلب الإلغاء في هذه المرحلة — استعمل الإبلاغ أو المراسلة'; end if;
  if o.stop_requested_at is not null then return jsonb_build_object('already', true); end if;
  update dtf_orders set stop_requested_at = now(), stop_request_reason = trim(p_reason), stop_requested_by = auth.uid() where id = p_order;
  insert into dtf_issues (order_id, reported_by, designer_id, printer_id, description)
  values (o.id, auth.uid(), o.designer_id, o.printer_id,
          case when o.status = 'printing' then 'طلب إيقاف الطباعة: ' else 'طلب إلغاء الطلبية: ' end || trim(p_reason));
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note)
  values (o.id, auth.uid(), o.status, o.status,
          case when o.status = 'printing' then 'الزبون طلب إيقاف الطباعة — ' else 'الزبون طلب إلغاء الطلبية — ' end || trim(p_reason));
  ttl := case when o.status = 'printing' then '⛔ أوقف الطباعة' else '⛔ الزبون يطلب الإلغاء' end;
  msg := case when o.status = 'printing' then 'الزبون يطلب إيقاف طباعة MD' else 'الزبون يطلب إلغاء MD' end || o.code || ' — ' || trim(p_reason);
  for r in select distinct id from dtf_profiles
           where active and (id = o.printer_id or id = o.designer_id or role in ('admin','manager')) loop
    insert into dtf_notifications(user_id, order_id, title, body) values (r.id, o.id, ttl, msg);
    begin perform nexus_push_private.personal_event(r.id, 'pro', 'print_stop'); exception when others then null; end;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

create or replace function dtf_order_stop_print(p_order uuid, p_by text, p_meters numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o dtf_orders; m numeric; ppm numeric := 0; fee numeric := 0; reason text; started boolean;
begin
  if (p_by in ('client','workshop')) is not true then raise exception 'حدّد سبب المشكل'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if not (dtf_order_cancel_allowed(o)
          or (o.stop_requested_at is not null and o.status in ('in_design','ready_to_print')
              and dtf_my_role() = 'designer' and o.designer_id = auth.uid())) then
    raise exception 'غير مسموح لك بإلغاء هذه الطلبية';
  end if;
  m := case when o.status = 'printing' then coalesce(p_meters, dtf_order_printed_meters(p_order), 0) else coalesce(p_meters, 0) end;
  if m < 0 or m > 10000 then raise exception 'عدد أمتار غير صحيح'; end if;
  m := round(m, 2);
  started := o.status = 'printing' or m > 0;
  if p_by = 'client' and m > 0 then
    select x.price_per_meter into ppm from dtf_price(100, o.client_id, coalesce(o.service_id, 'dtf')) x;
    fee := round(m * coalesce(ppm, 0));
  end if;
  reason := coalesce(nullif(trim(o.stop_request_reason), ''), 'إلغاء بطلب الزبون');
  update dtf_orders set
    status = 'cancelled', needs_confirmation = false, reject_reason = reason,
    cancel_by = p_by, cancel_reason = reason, cancel_meters = m, cancel_fee = nullif(fee, 0),
    cancelled_at = now(), cancelled_by = auth.uid(),
    print_amount = case when fee > 0 then fee else 0 end, delivery_fee = 0,
    billed_meters = case when fee > 0 then m else billed_meters end
  where id = p_order;
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), o.status, 'cancelled',
          case when started then 'أُوقفت الطباعة وأُلغيت — ' else 'أُلغيت بطلب الزبون — ' end
          || case p_by when 'client' then 'المشكل من الزبون' else 'المشكل من الورشة' end
          || ' — ' || m || ' م مطبوعة' || case when fee > 0 then ' — مستحق: ' || fee || ' دج' else '' end);
  insert into dtf_notifications(user_id, order_id, title, body)
  values (o.client_id, p_order, case when started then 'أُوقفت طباعة طلبيتك MD' else 'أُلغيت طلبيتك MD' end || o.code,
          case when fee > 0 then 'المبلغ المستحق عن ' || m || ' م المطبوعة: ' || fee || ' دج'
               else 'لا يُطلب منك أي مبلغ.' end);
  return jsonb_build_object('status', 'cancelled', 'meters', m, 'price_per_meter', ppm, 'fee', fee);
end $$;

create or replace function dtf_report_issue(p_order uuid, p_description text)
returns void language plpgsql security definer set search_path = public as $$
declare o dtf_orders; r record;
begin
  if dtf_my_role() is null then raise exception 'Non connecté'; end if;
  select * into o from dtf_orders where id = p_order and (client_id = auth.uid() or dtf_my_role() <> 'client');
  if o.id is null then raise exception 'Commande introuvable'; end if;
  insert into dtf_issues (order_id, reported_by, designer_id, printer_id, description)
  values (o.id, auth.uid(), o.designer_id, o.printer_id, p_description);
  if o.client_id = auth.uid() then
    for r in select distinct id from dtf_profiles
             where active and (id = o.printer_id or id = o.designer_id or role in ('admin','manager')) loop
      insert into dtf_notifications(user_id, order_id, title, body)
      values (r.id, o.id, '⚠️ بلاغ من الزبون MD' || o.code, left(coalesce(p_description, ''), 300));
      begin perform nexus_push_private.personal_event(r.id, 'pro', 'issue'); exception when others then null; end;
    end loop;
  end if;
end $$;

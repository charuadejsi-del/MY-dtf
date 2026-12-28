-- Le client annule lui-même une commande que l'atelier n'a pas encore commencée (statut « new »).
-- Même écriture que dtf_order_cancel sans impression : montant à zéro, motif et auteur gardés.
-- Dès qu'un designer ou un imprimeur l'a prise, dtf_client_request_stop reste le seul chemin.
create or replace function public.dtf_client_cancel_new(p_order uuid, p_reason text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare o dtf_orders; r record; why text := trim(coalesce(p_reason, ''));
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if length(why) not between 3 and 500 then raise exception 'اختر سبب الإلغاء'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.client_id is distinct from auth.uid() then raise exception 'الطلبية غير موجودة'; end if;
  if o.status = 'cancelled' then return jsonb_build_object('already', true); end if;
  if o.order_source <> 'app' then raise exception 'هذه الطلبية سجّلتها الورشة. راسلها لإلغائها'; end if;
  if o.status <> 'new' or o.print_started_at is not null or coalesce(dtf_order_printed_meters(p_order), 0) > 0 then
    raise exception 'بدأ العمل على طلبيتك. افتحها من جديد واطلب الإلغاء من الورشة';
  end if;
  if coalesce(o.amount_paid, 0) > 0 or coalesce(o.deposit, 0) > 0 then raise exception 'دفعت من هذه الطلبية. راسل الورشة لإلغائها وإرجاع المبلغ'; end if;
  if exists (select 1 from nexus_group_private.members m join nexus_group_private.groups g on g.id = m.group_id where m.order_id = p_order and g.state <> 'cancelled') then
    raise exception 'هذه الطلبية ضمن مجموعة. راسل الورشة لإلغائها';
  end if;
  perform set_config('dtf.price_note', 'أُلغيت، لا تدفع شيئاً', true);
  update dtf_orders set
    status = 'cancelled', needs_confirmation = false, cancel_by = 'client', cancel_reason = why,
    cancel_meters = 0, cancel_fee = null, cancelled_at = now(), cancelled_by = auth.uid(), print_amount = 0, delivery_fee = 0
  where id = p_order;
  perform set_config('dtf.price_note', '', true);
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), 'new', 'cancelled', 'ألغاها الزبون قبل بدء العمل — ' || why);
  for r in select id from dtf_profiles where active and role in ('admin', 'manager') loop
    insert into dtf_notifications(user_id, order_id, title, body)
    values (r.id, p_order, 'الزبون ألغى MD' || o.code, 'لم يبدأ العمل عليها — ' || why);
  end loop;
  return jsonb_build_object('ok', true);
end $function$;

revoke all on function public.dtf_client_cancel_new(uuid, text) from public, anon;
grant execute on function public.dtf_client_cancel_new(uuid, text) to authenticated;

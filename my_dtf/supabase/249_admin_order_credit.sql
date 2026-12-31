-- 249 : deux gestes que le gérant demande à son assistant, après sa confirmation. Administrateur seulement.
-- 1. Une commande annulée redevient « livrée, à crédit » : l'annulation avait mis son prix à zéro, il est recalculé.
-- 2. Une commande notée payée alors que l'argent n'est jamais arrivé redevient une dette, d'où que vienne le montant inscrit.
-- p_apply = false ne fait que dire ce qui va changer.

-- La garde du comptoir laisse passer ce seul retour, demandé par la fonction ci-dessous.
-- Et une commande d'articles déjà livrée peut de nouveau être modifiée : la garde refusait jusqu'au paiement de sa dette.
create or replace function public.dtf_manual_order_guard()
returns trigger language plpgsql set search_path to 'public'
as $function$
declare sent boolean:=old.delivery_mode<>'pickup' and old.status='shipped';
  back boolean:=old.status::text in ('cancelled','rejected') and coalesce(current_setting('dtf.admin_back',true)='yes',false);
begin
  if old.order_source<>'counter' then return new; end if;
  if old.price_locked and not coalesce(current_setting('dtf.price_ok',true)='yes',false) then new.print_amount:=old.print_amount;new.price_per_meter:=old.price_per_meter;new.price_locked:=true; end if;
  if new.status='delivered' and old.status<>'delivered' and not sent and not back then
    if old.status<>'ready_pickup' or new.amount_paid is distinct from old.amount_paid then raise exception 'استعمل تسليم الكونتوار بعد تسجيل الدفعات'; end if;
    if old.print_amount>old.amount_paid and not exists(select 1 from dtf_profiles where id=old.client_id and credit_allowed) then raise exception 'الزبون غير مسموح له بالدين'; end if;
  end if;
  if old.order_type='products' and new.status='ready_pickup' and (new.press_qty_done<new.press_qty_total or new.press_released_at is null) then
    if old.status='printing' then new.status:='printed'; else raise exception 'الضغط غير مكتمل'; end if;
  end if;
  if old.order_type='products' and new.status='delivered' and old.status<>'delivered' and ((old.status<>'ready_pickup' and not sent) or new.press_qty_done<>new.press_qty_total) then raise exception 'الطلبية غير جاهزة'; end if;
  if new.status='cancelled' and old.status<>'cancelled' and not coalesce(current_setting('dtf.manual_cancel',true)='yes',false) then raise exception 'استعمل إلغاء الطلبية اليدوية'; end if;
  return new;
end$function$;

create or replace function public.dtf_admin_order_restore(p_order uuid, p_code bigint, p_amount numeric default null, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare o dtf_orders; st text; why text; svc text; len numeric; m numeric; ppm numeric; mn numeric; fee numeric; calc numeric; amt numeric; d numeric; cut numeric; locked boolean; res jsonb;
begin
  if auth.uid() is null or dtf_my_role()::text is distinct from 'admin' then raise exception 'هذه العملية للمدير فقط' using errcode='42501'; end if;
  if p_amount is not null and (not (p_amount > 0 and p_amount <= 100000000) or p_amount <> round(p_amount, 2)) then raise exception 'السعر غير صحيح'; end if;
  if p_apply then select * into o from dtf_orders where id = p_order for update; else select * into o from dtf_orders where id = p_order; end if;
  if o.id is null or o.code is distinct from p_code then raise exception 'الطلبية غير موجودة'; end if;
  st := o.status::text;
  -- Coupure réseau après le clic : la même demande répond la même chose.
  if p_apply and st = 'delivered' and exists (select 1 from dtf_order_events e where e.order_id = o.id and e.actor_id = auth.uid() and e.note like 'أُلغي الإلغاء:%' and e.created_at > now() - interval '1 hour') then
    return jsonb_build_object('why', null, 'code', o.code, 'amount', o.print_amount, 'applied', true, 'again', true);
  end if;
  svc := coalesce(o.service_id, 'dtf'); fee := case when o.opt_cut then coalesce(o.opt_cut_fee, 0) else 0 end;
  len := coalesce(nullif(o.final_length_cm, 0), o.estimated_length_cm, 0); ppm := o.price_per_meter;
  if o.order_type = 'print' and len > 0 then
    -- Le prix du mètre reste celui de la commande ; les mètres sont relus, l'annulation ayant pu les remplacer par les mètres déjà imprimés.
    select x.billed_meters, coalesce(nullif(o.price_per_meter, 0), x.price_per_meter) into m, ppm from dtf_price(len, o.client_id, svc) x;
    mn := case when svc = 'dtf' then (select min_order_amount from dtf_settings where id = 1) else (select min_order_amount from dtf_services where id = svc) end;
  end if;
  calc := case when o.print_amount > 0 and coalesce(o.cancel_fee, 0) = 0 then o.print_amount
    when m > 0 then greatest(round(m * ppm), coalesce(mn, 0)) - coalesce(o.counter_discount, 0) + fee end;
  if calc <= 0 then calc := null; end if;
  amt := coalesce(p_amount, calc);
  why := case
    when st not in ('cancelled', 'rejected') then 'الطلبية ليست ملغاة'
    when nexus_group_private.is_draft(o.id) then 'الزبون لم يؤكد جميع ملفات الطلبية بعد'
    when o.order_type = 'products' then 'هي طلبية سلع، وسلعتها رجعت إلى المخزون. سجّلها من جديد من الكونتوار'
    when exists (select 1 from nexus_group_private.members where order_id = o.id) then 'هي جزء من طلبية متعددة الخدمات'
    when o.tracking_number is not null then 'لها طرد عند شركة التوصيل'
    when exists (select 1 from dtf_invoice_orders z join dtf_invoices v on v.id = z.invoice_id where z.order_id = o.id and v.status = 'locked') then 'الطلبية في فاتورة مقفلة'
    when exists (select 1 from authentic_production_requests where dtf_order_id = o.id) then 'هي طلبية من متجر AUTHENTIC'
    when amt is null then 'سعرها غير معروف. اطلبها مع السعر'
    when amt <= fee then 'السعر أقل من ثمن القصّ'
    when amt < coalesce(o.amount_paid, 0) then 'السعر أقل من المدفوع (' || trim_scale(o.amount_paid) || ' دج)'
  end;
  res := jsonb_build_object('why', why, 'code', o.code, 'status', st, 'amount', amt, 'usual', calc, 'paid', coalesce(o.amount_paid, 0), 'debt', amt - coalesce(o.amount_paid, 0),
    'meters', m, 'per_meter', ppm, 'credit', coalesce((select credit_allowed from dtf_profiles where id = o.client_id), false), 'was_sent', o.delivery_mode <> 'pickup', 'applied', p_apply);
  if not p_apply then return res; end if;
  if why is not null then raise exception '%', why; end if;

  cut := coalesce(o.counter_discount, 0); locked := o.price_locked;
  if p_amount is distinct from calc and p_amount is not null then
    -- Prix dit par le gérant : remise s'il baisse, prix du mètre s'il monte, comme pour un changement de prix.
    locked := true; d := p_amount - coalesce(calc, p_amount);
    if d < 0 then cut := cut - d;
    else
      if d > cut and m > 0 then ppm := round((p_amount - fee) / m, 2); end if;
      cut := greatest(0, cut - d);
    end if;
  end if;
  perform set_config('dtf.price_ok', 'yes', true); perform set_config('dtf.admin_back', 'yes', true);
  perform set_config('dtf.price_note', 'سعر الطلبية: ' || trim_scale(amt) || ' دج', true);
  update dtf_orders set status = 'delivered', print_amount = amt - fee, price_per_meter = ppm, billed_meters = coalesce(m, billed_meters), counter_discount = cut, price_locked = locked,
    delivery_mode = 'pickup', delivery_fee = 0, courier_id = null, courier_state = null, needs_confirmation = false,
    cut_done_at = case when opt_cut then coalesce(cut_done_at, now()) else cut_done_at end, cut_done_by = case when opt_cut then coalesce(cut_done_by, auth.uid()) else cut_done_by end,
    cancel_by = null, cancel_reason = null, cancel_meters = null, cancel_fee = null, cancelled_at = null, cancelled_by = null, reject_reason = null
  where id = o.id;
  perform set_config('dtf.price_ok', 'no', true); perform set_config('dtf.admin_back', 'no', true); perform set_config('dtf.price_note', '', true);
  if not exists (select 1 from dtf_orders where id = o.id and status = 'delivered' and print_amount = amt) then raise exception 'لم ترجع الطلبية، أعد المحاولة'; end if;
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note)
  values (o.id, auth.uid(), o.status, 'delivered', 'أُلغي الإلغاء: مسلَّمة بالدين، السعر ' || trim_scale(amt) || ' دج' || case when o.amount_paid > 0 then '، مدفوع منها ' || trim_scale(o.amount_paid) || ' دج' else '' end);
  return res;
end $function$;
revoke all on function public.dtf_admin_order_restore(uuid, bigint, numeric, boolean) from public, anon;
grant execute on function public.dtf_admin_order_restore(uuid, bigint, numeric, boolean) to authenticated;

create or replace function public.dtf_admin_order_unpay(p_order uuid, p_code bigint, p_expected numeric, p_reason text, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare o dtf_orders; y record; why text; r text := trim(coalesce(p_reason, '')); paid numeric; live numeric; open_da numeric; box numeric; rest numeric; driver numeric; res jsonb;
begin
  if auth.uid() is null or dtf_my_role()::text is distinct from 'admin' then raise exception 'إلغاء الدفعات خاص بالمدير' using errcode='42501'; end if;
  if p_apply then perform nexus_treasury_private.lock_ledger(); select * into o from dtf_orders where id = p_order for update;
  else select * into o from dtf_orders where id = p_order; end if;
  if o.id is null or o.code is distinct from p_code then raise exception 'الطلبية غير موجودة'; end if;
  paid := coalesce(o.amount_paid, 0);
  -- Déjà fait (nouvel essai après une coupure) : rien de plus à annuler.
  if p_apply and paid <= 0 then return jsonb_build_object('why', null, 'code', o.code, 'applied', true, 'again', true); end if;
  select coalesce(sum(z.amount), 0), coalesce(sum(z.amount) filter (where z.place = 'open'), 0) into live, open_da
    from (select p.amount, nexus_treasury_private.payment_place(p.id) place from dtf_payments p where p.order_id = o.id and not exists (select 1 from dtf_payment_voids v where v.payment_id = p.id)) z;
  -- Boîte de retrait : le client a déclaré avoir payé, et personne n'a encore compté.
  box := case when o.box_state = 'declared' then least(coalesce(o.box_declared, 0), greatest(paid - live, 0)) else 0 end;
  rest := greatest(paid - live - box, 0);
  driver := case when o.courier_id is not null then least(coalesce(o.courier_collected, 0), rest) else 0 end;
  why := case
    when o.status::text in ('cancelled', 'rejected') then 'الطلبية ملغاة'
    when paid <= 0 then 'ليست مدفوعة أصلًا'
    when o.ship_paid_at is not null and not coalesce(o.ship_credit, false) then 'مالها جاء من شركة التوصيل'
    when driver > 0 and dtf_courier_balance(o.courier_id) < driver then 'السائق سلّم مالها للورشة وحُسب معه'
  end;
  res := jsonb_build_object('why', why, 'code', o.code, 'status', o.status, 'paid', paid, 'drawer', open_da, 'driver', driver, 'box', box, 'debt', greatest(coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0), 0), 'applied', p_apply);
  if not p_apply then return res; end if;
  if why is not null then raise exception '%', why; end if;
  if p_expected is distinct from paid then raise exception 'تغيّر المبلغ المدفوع إلى % دج، اطلب العملية من جديد', trim_scale(paid); end if;
  if length(r) not between 2 and 300 then raise exception 'اكتب السبب'; end if;
  for y in select p.id, p.amount from dtf_payments p where p.order_id = o.id and not exists (select 1 from dtf_payment_voids v where v.payment_id = p.id) order by p.id loop
    perform dtf_payment_void(o.id, y.id, y.amount, r, gen_random_uuid());
  end loop;
  if box > 0 then perform dtf_box_confirm(o.id, 0); end if;
  select amount_paid into rest from dtf_orders where id = o.id;
  if rest > 0 then
    insert into dtf_order_events(order_id, actor_id, from_status, to_status, note) values (o.id, auth.uid(), o.status, o.status, 'إلغاء دفعة خاطئة ' || trim_scale(rest) || ' دج: ' || r);
  end if;
  update dtf_orders set amount_paid = 0, deposit = 0, box_state = case when box_state in ('confirmed', 'partial') then 'unpaid' else box_state end,
    courier_collected = case when driver > 0 then courier_collected - driver else courier_collected end where id = o.id;
  return res;
end $function$;
revoke all on function public.dtf_admin_order_unpay(uuid, bigint, numeric, text, boolean) from public, anon;
grant execute on function public.dtf_admin_order_unpay(uuid, bigint, numeric, text, boolean) to authenticated;

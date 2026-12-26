-- 232 : opérations préparées par l'assistant du gérant (site admin et debieb AI). Administrateur seulement.
-- 1) prix d'une commande fixé à la main ; 2) ce prix n'est plus recalculé ensuite ; 3) moyens de joindre un client ; 4) envoi de messages sans doublon.

create or replace function public.dtf_admin_set_price(p_order uuid, p_amount numeric, p_expected numeric, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare o public.dtf_orders; fee numeric; d numeric; cut numeric; ppm numeric; why text;
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'تغيير السعر للمدير فقط' using errcode='42501'; end if;
  if p_amount is null or not (p_amount > 0 and p_amount <= 100000000) or p_amount <> round(p_amount, 2) then raise exception 'السعر غير صحيح'; end if;
  if p_apply then select * into o from public.dtf_orders where id = p_order for update;
  else select * into o from public.dtf_orders where id = p_order; end if;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  fee := case when o.opt_cut then coalesce(o.opt_cut_fee, 0) else 0 end;
  why := case
    when nexus_group_private.is_draft(o.id) then 'الزبون لم يؤكد جميع ملفات الطلبية بعد'
    when o.status::text in ('cancelled','rejected') then 'الطلبية ملغاة'
    when o.status::text = 'shipped' or o.tracking_number is not null then 'خرج الطرد بهذا السعر مع شركة التوصيل'
    when o.reward_gross_amount is not null or exists (select 1 from nexus_rewards_private.group_redemptions g join nexus_group_private.members m on m.group_id = g.group_id where m.order_id = o.id and g.status in ('reserved','allocated','used')) then 'على هذه الطلبية تخفيض مكافأة'
    when exists (select 1 from public.dtf_invoice_orders z join public.dtf_invoices v on v.id = z.invoice_id where z.order_id = o.id and v.status = 'locked') then 'الطلبية في فاتورة مقفلة'
    when p_amount <= fee then 'السعر أقل من ثمن القصّ'
    when p_amount + coalesce(o.delivery_fee, 0) < coalesce(o.amount_paid, 0) then 'السعر الجديد أقل من المدفوع (' || trim_scale(o.amount_paid) || ' دج)'
    when o.order_type = 'products' and p_amount > coalesce(o.print_amount, 0) + coalesce(o.counter_discount, 0) then 'لزيادة سعر طلبية سلع غيّر سعر السلعة من صفحة الطلبية'
  end;
  if p_apply then
    if o.print_amount = p_amount then return jsonb_build_object('old_amount', o.print_amount, 'amount', o.print_amount, 'why', null, 'applied', true, 'same', true); end if;
    if why is not null then raise exception '%', why; end if;
    if p_expected is distinct from o.print_amount then raise exception 'تغيّر سعر الطلبية إلى % دج، اطلب العملية من جديد', trim_scale(o.print_amount); end if;
    -- La facture montre une remise si le prix baisse ; si le prix monte au-delà, c'est le prix du mètre qui change.
    d := p_amount - coalesce(o.print_amount, 0); ppm := o.price_per_meter;
    if d < 0 then cut := coalesce(o.counter_discount, 0) - d;
    else
      cut := greatest(0, coalesce(o.counter_discount, 0) - d);
      if d > coalesce(o.counter_discount, 0) and coalesce(o.billed_meters, 0) > 0 then ppm := round((p_amount - fee) / o.billed_meters, 2); end if;
    end if;
    perform set_config('dtf.price_ok', 'yes', true);
    perform set_config('dtf.price_note', 'السعر الجديد: ' || trim_scale(p_amount) || ' دج', true);
    update public.dtf_orders set print_amount = p_amount - fee, counter_discount = cut, price_per_meter = ppm, price_locked = true where id = o.id;
    perform set_config('dtf.price_ok', 'no', true); perform set_config('dtf.price_note', '', true);
    if (select print_amount from public.dtf_orders where id = o.id) is distinct from p_amount then raise exception 'لم يتغير السعر، أعد المحاولة'; end if;
    insert into public.dtf_order_events(order_id, actor_id, from_status, to_status, note)
    values (o.id, auth.uid(), o.status, o.status, 'السعر: ' || trim_scale(coalesce(o.print_amount, 0)) || ' → ' || trim_scale(p_amount) || ' دج، حدّده المدير');
  end if;
  return jsonb_build_object('old_amount', o.print_amount, 'amount', p_amount, 'why', why, 'applied', p_apply);
end $$;

-- Un prix fixé par l'administrateur reste fixe quand le métrage change (les commandes du comptoir ont déjà leur propre garde).
create or replace function public.dtf_admin_price_guard()
returns trigger language plpgsql set search_path to 'public'
as $$
begin
  if coalesce(current_setting('dtf.price_ok', true) = 'yes', false) or new.status::text in ('cancelled','rejected') then return new; end if;
  new.print_amount := old.print_amount; new.price_per_meter := old.price_per_meter;
  return new;
end $$;
drop trigger if exists dtf_admin_price_guard on public.dtf_orders;
create trigger dtf_admin_price_guard before update on public.dtf_orders for each row
  when (old.price_locked and old.order_source <> 'counter' and new.print_amount is distinct from old.print_amount)
  execute function public.dtf_admin_price_guard();

create or replace function public.dtf_admin_client_reach(p_clients uuid[])
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501'; end if;
  if p_clients is null or cardinality(p_clients) not between 1 and 200 then raise exception 'حدد الزبائن'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'phone', p.phone, 'app', exists (select 1 from public.dtf_personal_push_devices d where d.user_id = p.id and d.app = 'client')))
    from public.dtf_profiles p where p.id = any(p_clients) and p.role::text = 'client'), '[]'::jsonb);
end $$;

create or replace function public.dtf_admin_send_messages(p_lines jsonb, p_request uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare old nexus_treasury_private.requests; pay jsonb; x jsonb; b text; c uuid; n int := 0; res jsonb;
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501'; end if;
  if p_request is null or p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'عملية غير صالحة'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text, 730071));
  pay := jsonb_build_object('kind', 'messages', 'lines', p_lines);
  select * into old from nexus_treasury_private.requests where id = p_request;
  if found then
    if old.actor <> auth.uid() or old.payload <> pay then raise exception 'رقم العملية مستخدم'; end if;
    return old.result;
  end if;
  for x in select value from jsonb_array_elements(p_lines) loop
    c := (x->>'client')::uuid; b := trim(coalesce(x->>'body', ''));
    if length(b) not between 1 and 1000 then raise exception 'الرسالة فارغة أو طويلة جداً'; end if;
    if not exists (select 1 from public.dtf_profiles where id = c and role::text = 'client' and active) then raise exception 'الزبون غير موجود'; end if;
    insert into public.dtf_messages(client_id, sender_id, from_staff, body) values (c, auth.uid(), true, b); n := n + 1;
  end loop;
  res := jsonb_build_object('sent', n);
  insert into nexus_treasury_private.requests(id, actor, payload, result) values (p_request, auth.uid(), pay, res);
  return res;
end $$;

revoke all on function public.dtf_admin_set_price(uuid, numeric, numeric, boolean), public.dtf_admin_client_reach(uuid[]), public.dtf_admin_send_messages(jsonb, uuid), public.dtf_admin_price_guard() from public, anon;
grant execute on function public.dtf_admin_set_price(uuid, numeric, numeric, boolean), public.dtf_admin_client_reach(uuid[]), public.dtf_admin_send_messages(jsonb, uuid) to authenticated;

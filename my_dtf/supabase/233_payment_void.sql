-- 233 : annuler un paiement saisi par erreur (administrateur seulement).
-- Rien n'est effacé : le paiement reste, marqué annulé avec son motif et son auteur ; la dette revient sur la commande.
-- Espèces de la session ouverte : sortie de correction du tiroir. Session déjà clôturée : le comptage de clôture a déjà
-- corrigé le tiroir, on n'y touche donc pas une seconde fois.
create table if not exists public.dtf_payment_voids (
  payment_id bigint primary key references public.dtf_payments(id) on delete cascade,
  reason text not null check (length(trim(reason)) between 1 and 300),
  actor uuid not null references public.dtf_profiles(id),
  at timestamptz not null default now()
);
alter table public.dtf_payment_voids enable row level security;
revoke all on public.dtf_payment_voids from public, anon, authenticated;

-- Où se trouve l'argent d'un paiement : open (tiroir ouvert), closed (session clôturée), none (pas d'espèces en caisse).
create or replace function nexus_treasury_private.payment_place(p_payment bigint)
returns text language sql stable security definer set search_path to ''
as $$
  select case when j.id is null then 'none'
    when exists (select 1 from nexus_treasury_private.sessions s where s.closed_at is null and j.at >= s.opened_at) then 'open' else 'closed' end
  from (select 1) x left join nexus_treasury_private.journal j on j.source_ref = 'customer:' || p_payment::text
$$;
revoke all on function nexus_treasury_private.payment_place(bigint) from public, anon, authenticated;

create or replace function public.dtf_order_payments(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare o dtf_orders; live numeric;
begin
  if not dtf_is_counter() then raise exception 'غير مسموح' using errcode = '42501'; end if;
  select * into o from dtf_orders where id = p_order;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  select coalesce(sum(y.amount), 0) into live from dtf_payments y where y.order_id = o.id and not exists (select 1 from dtf_payment_voids v where v.payment_id = y.id);
  return jsonb_build_object(
    'can_void', dtf_my_role() = 'admin',
    -- « تم التسليم والدفع » inscrit un montant payé sans ligne de paiement.
    'loose', case when o.delivery_mode = 'pickup' and o.courier_id is null and o.tracking_number is null and o.box_state is distinct from 'declared'
             then greatest(coalesce(o.amount_paid, 0) - live, 0) else 0 end,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'amount', y.amount, 'method', y.method, 'at', y.created_at,
        'by', (select full_name from dtf_profiles where id = y.received_by), 'place', nexus_treasury_private.payment_place(y.id),
        'void', case when v.payment_id is not null then jsonb_build_object('reason', v.reason, 'at', v.at, 'by', (select full_name from dtf_profiles where id = v.actor)) end)
      order by y.created_at desc, y.id desc) from dtf_payments y left join dtf_payment_voids v on v.payment_id = y.id where y.order_id = o.id), '[]'::jsonb));
end $$;

create or replace function public.dtf_payment_void(p_order uuid, p_payment bigint, p_amount numeric, p_reason text, p_request uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare o dtf_orders; y dtf_payments; j nexus_treasury_private.journal; old nexus_treasury_private.requests;
  pay jsonb; res jsonb; why text := trim(coalesce(p_reason, '')); place text := 'none'; amt numeric; loose numeric;
begin
  if auth.uid() is null or dtf_my_role()::text is distinct from 'admin' then raise exception 'إلغاء الدفعات خاص بالمدير' using errcode = '42501'; end if;
  if p_order is null or p_request is null or p_amount is null or p_amount <= 0 or length(why) not between 1 and 300 then raise exception 'سبب الإلغاء إجباري'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text, 730071));
  pay := jsonb_build_object('kind', 'void', 'order', p_order, 'payment', p_payment, 'amount', p_amount, 'reason', why);
  select * into old from nexus_treasury_private.requests where id = p_request;
  if found then
    if old.actor <> auth.uid() or old.payload <> pay then raise exception 'رقم العملية مستخدم'; end if;
    return old.result;
  end if;
  perform nexus_treasury_private.lock_ledger();
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if p_payment is null then
    loose := (dtf_order_payments(o.id)->>'loose')::numeric;
    if loose <= 0 or abs(loose - p_amount) > 0.001 then raise exception 'تغيّر المبلغ المدفوع، حدّث الصفحة'; end if;
    amt := loose;
  else
    select * into y from dtf_payments where id = p_payment and order_id = o.id;
    if y.id is null or abs(y.amount - p_amount) > 0.001 then raise exception 'الدفعة غير موجودة في هذه الطلبية'; end if;
    if exists (select 1 from dtf_payment_voids where payment_id = y.id) then raise exception 'هذه الدفعة ملغاة من قبل'; end if;
    amt := y.amount; place := nexus_treasury_private.payment_place(y.id);
    if place = 'open' then
      select * into j from nexus_treasury_private.journal where source_ref = 'customer:' || y.id::text;
      perform nexus_treasury_private.require_drawer();
      if nexus_treasury_private.balance('reception') < j.amount then raise exception 'المبلغ لم يعد في صندوق الكونتوار. أرجعه من الخزنة إلى الصندوق ثم ألغِ الدفعة'; end if;
      perform nexus_treasury_private.post(gen_random_uuid(), 'withdrawal', j.destination, null, j.amount, 'تصحيح: إلغاء دفعة MD' || o.code || '، ' || why, null, 'reverse:' || j.id::text);
    end if;
    insert into dtf_payment_voids(payment_id, reason, actor) values (y.id, why, auth.uid());
  end if;
  update dtf_orders set amount_paid = greatest(coalesce(amount_paid, 0) - amt, 0), deposit = least(coalesce(deposit, 0), greatest(coalesce(amount_paid, 0) - amt, 0)) where id = o.id returning * into o;
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note) values (o.id, auth.uid(), o.status, o.status, 'إلغاء دفعة خاطئة ' || round(amt, 2) || ' دج: ' || why);
  res := jsonb_build_object('code', o.code, 'amount', amt, 'place', place, 'remaining', dtf_order_due(o));
  insert into nexus_treasury_private.requests(id, actor, payload, result) values (p_request, auth.uid(), pay, res);
  return res;
end $$;
revoke all on function public.dtf_order_payments(uuid), public.dtf_payment_void(uuid, bigint, numeric, text, uuid) from public, anon;
grant execute on function public.dtf_order_payments(uuid), public.dtf_payment_void(uuid, bigint, numeric, text, uuid) to authenticated;

-- Les lectures existantes ne comptent plus les paiements annulés.
do $$
declare r record; d text; n int;
  live constant text := 'not exists (select 1 from public.dtf_payment_voids zv where zv.payment_id = ';
begin
  for r in select * from (values
    ('public.dtf_counter_today(date)', 'where (created_at at time zone ''Africa/Algiers'')::date = d', 'where ' || live || 'dtf_payments.id) and (created_at at time zone ''Africa/Algiers'')::date = d', 3),
    ('public.dtf_counter_card_base_046(uuid)', 'from dtf_payments y where y.order_id = o.id', 'from dtf_payments y where y.order_id = o.id and ' || live || 'y.id)', 1),
    ('public.dtf_client_detail(uuid)', 'on o.id = y.order_id where o.client_id = p.id', 'on o.id = y.order_id where o.client_id = p.id and ' || live || 'y.id)', 1),
    ('public.dtf_client_order_insights(uuid)', 'from dtf_payments p where p.order_id=o.id', 'from dtf_payments p where p.order_id=o.id and ' || live || 'p.id)', 1),
    ('nexus_cash_private.sources(date,date)', 'where p.method=''cash''', 'where ' || live || 'p.id) and p.method=''cash''', 1)
  ) t(f, a, b, k) loop
    d := pg_get_functiondef(r.f::regprocedure);
    if position('dtf_payment_voids' in d) > 0 then continue; end if;
    n := (length(d) - length(replace(d, r.a, ''))) / length(r.a);
    if n <> r.k then raise exception '% : ancre trouvée % fois', r.f, n; end if;
    execute replace(d, r.a, r.b);
  end loop;
end $$;
create or replace view agent_ro.payments_v as
  select p.id, p.order_id, o.code as order_code, p.amount, p.method, p.created_at
  from public.dtf_payments p left join public.dtf_orders o on o.id = p.order_id
  where not exists (select 1 from public.dtf_payment_voids zv where zv.payment_id = p.id);

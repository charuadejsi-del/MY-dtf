-- 038 : Fournisseurs (achats, dettes, paiements), fiche clients (dettes, règlement), relais R2 → PC de l'atelier.

-- ===================== Fournisseurs =====================
create table if not exists public.dtf_suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  phone text, address text, note text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.dtf_supplier_purchases (
  id bigserial primary key,
  supplier_id uuid not null references public.dtf_suppliers(id),
  kind text not null check (kind in ('film','ink','powder','other')),
  label text, qty numeric(12,3) not null default 0, length_m numeric(10,2),
  total numeric(12,2) not null check (total >= 0),
  paid_now numeric(12,2) not null default 0 check (paid_now >= 0),
  note text, created_by uuid references public.dtf_profiles(id),
  created_at timestamptz not null default now()
);
create table if not exists public.dtf_supplier_payments (
  id bigserial primary key,
  supplier_id uuid not null references public.dtf_suppliers(id),
  amount numeric(12,2) not null check (amount > 0),
  note text, created_by uuid references public.dtf_profiles(id),
  created_at timestamptz not null default now()
);
alter table public.dtf_suppliers enable row level security;
alter table public.dtf_supplier_purchases enable row level security;
alter table public.dtf_supplier_payments enable row level security;
create policy "dtf fournisseurs lecture" on public.dtf_suppliers for select to authenticated using (dtf_is_staff_admin());
create policy "dtf achats lecture" on public.dtf_supplier_purchases for select to authenticated using (dtf_is_staff_admin());
create policy "dtf paiements fournisseur lecture" on public.dtf_supplier_payments for select to authenticated using (dtf_is_staff_admin());
grant select on public.dtf_suppliers, public.dtf_supplier_purchases, public.dtf_supplier_payments to authenticated;
grant all on public.dtf_suppliers, public.dtf_supplier_purchases, public.dtf_supplier_payments to service_role;
grant usage, select on sequence public.dtf_supplier_purchases_id_seq, public.dtf_supplier_payments_id_seq to authenticated, service_role;

create or replace function public.dtf_supplier_debt(p_supplier uuid)
returns numeric language sql stable security definer set search_path to 'public'
as $$
  select coalesce((select sum(total - paid_now) from dtf_supplier_purchases where supplier_id = p_supplier), 0)
       - coalesce((select sum(amount) from dtf_supplier_payments where supplier_id = p_supplier), 0)
$$;

create or replace function public.dtf_supplier_save(p_id uuid, p_name text, p_phone text, p_address text, p_note text, p_active boolean default true)
returns uuid language plpgsql security definer set search_path to 'public'
as $$
declare i uuid;
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'اسم المورّد مطلوب'; end if;
  if p_id is null then
    insert into dtf_suppliers (name, phone, address, note) values (trim(p_name), nullif(trim(p_phone), ''), nullif(trim(p_address), ''), nullif(trim(p_note), ''))
    returning id into i;
  else
    update dtf_suppliers set name = trim(p_name), phone = nullif(trim(p_phone), ''), address = nullif(trim(p_address), ''), note = nullif(trim(p_note), ''),
           active = coalesce(p_active, true) where id = p_id returning id into i;
    if i is null then raise exception 'مورّد غير موجود'; end if;
  end if;
  return i;
exception when unique_violation then raise exception 'يوجد مورّد بهذا الاسم';
end $$;

-- Achat chez un fournisseur : entre aussi en stock (rouleaux, encre, poudre) ; le reste dû devient une dette.
create or replace function public.dtf_supplier_purchase(p_supplier uuid, p_kind text, p_qty numeric, p_total numeric, p_paid numeric,
  p_length_m numeric default null, p_label text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare s dtf_suppliers; n text;
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  perform dtf_require_shift();
  select * into s from dtf_suppliers where id = p_supplier;
  if s.id is null then raise exception 'مورّد غير موجود'; end if;
  if p_kind not in ('film','ink','powder','other') then raise exception 'نوع غير معروف'; end if;
  if p_total is null or p_total < 0 then raise exception 'المبلغ غير صحيح'; end if;
  if coalesce(p_paid, 0) < 0 or coalesce(p_paid, 0) > p_total + 0.001 then raise exception 'المدفوع أكبر من المبلغ'; end if;
  n := nullif(trim(coalesce(p_note, '')), '');
  if p_kind = 'film' then
    if p_qty is null or p_qty < 1 or p_qty <> trunc(p_qty) then raise exception 'عدد الرولوات غير صحيح'; end if;
    if p_length_m is null or p_length_m <= 0 then raise exception 'طول الرولو مطلوب'; end if;
    perform dtf_add_rolls(p_qty::int, p_length_m, round(p_total / p_qty, 2), s.name, n);
  elsif p_kind in ('ink', 'powder') then
    if p_qty is null or p_qty <= 0 then raise exception 'الكمية غير صحيحة'; end if;
    perform dtf_add_supply(p_kind, p_qty * 1000, p_total, s.name, n);
  elsif p_qty is null or p_qty < 0 then raise exception 'الكمية غير صحيحة';
  end if;
  insert into dtf_supplier_purchases (supplier_id, kind, label, qty, length_m, total, paid_now, note, created_by)
  values (p_supplier, p_kind, nullif(trim(coalesce(p_label, '')), ''), coalesce(p_qty, 0), p_length_m, round(p_total, 2), round(coalesce(p_paid, 0), 2), n, auth.uid());
  return jsonb_build_object('debt', dtf_supplier_debt(p_supplier));
end $$;

create or replace function public.dtf_supplier_pay(p_supplier uuid, p_amount numeric, p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare d numeric;
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  perform dtf_require_shift();
  d := dtf_supplier_debt(p_supplier);
  if p_amount is null or p_amount <= 0 then raise exception 'المبلغ غير صحيح'; end if;
  if p_amount > d + 0.001 then raise exception 'المبلغ أكبر من الدَّين (%)', d; end if;
  insert into dtf_supplier_payments (supplier_id, amount, note, created_by) values (p_supplier, round(p_amount, 2), nullif(trim(coalesce(p_note, '')), ''), auth.uid());
  return jsonb_build_object('debt', dtf_supplier_debt(p_supplier));
end $$;

create or replace function public.dtf_suppliers_board()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  return jsonb_build_object(
    'suppliers', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'address', s.address, 'note', s.note, 'active', s.active,
        'purchased', coalesce((select sum(total) from dtf_supplier_purchases where supplier_id = s.id), 0),
        'paid', coalesce((select sum(paid_now) from dtf_supplier_purchases where supplier_id = s.id), 0) + coalesce((select sum(amount) from dtf_supplier_payments where supplier_id = s.id), 0),
        'debt', dtf_supplier_debt(s.id),
        'last_at', (select max(created_at) from dtf_supplier_purchases where supplier_id = s.id)) order by s.active desc, s.name) from dtf_suppliers s), '[]'::jsonb),
    'debt_total', coalesce((select sum(dtf_supplier_debt(id)) from dtf_suppliers), 0));
end $$;

create or replace function public.dtf_supplier_detail(p_supplier uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  return jsonb_build_object(
    'debt', dtf_supplier_debt(p_supplier),
    'history', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
        select jsonb_build_object('type', 'purchase', 'kind', kind, 'label', label, 'qty', qty, 'length_m', length_m, 'total', total, 'paid', paid_now, 'note', note,
               'by', (select full_name from dtf_profiles where id = created_by), 'at', created_at) x from dtf_supplier_purchases where supplier_id = p_supplier
        union all
        select jsonb_build_object('type', 'payment', 'amount', amount, 'note', note, 'by', (select full_name from dtf_profiles where id = created_by), 'at', created_at)
          from dtf_supplier_payments where supplier_id = p_supplier) h), '[]'::jsonb));
end $$;

-- ===================== Clients =====================
create or replace function public.dtf_order_due(o dtf_orders)
returns numeric language sql immutable
as $$ select greatest(coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0) - coalesce(o.amount_paid,0), 0) $$;

create or replace function public.dtf_clients_board(p_search text default null)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare q text := nullif(trim(coalesce(p_search, '')), '');
begin
  if not (dtf_is_staff_admin() or dtf_my_role() = 'counter') then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'clients', coalesce((select jsonb_agg(c order by (c->>'debt')::numeric desc, c->>'last_at' desc nulls last) from (
        select jsonb_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'wilaya', p.wilaya, 'special_price', p.special_price,
               'credit_allowed', p.credit_allowed, 'created_at', p.created_at,
               'orders', (select count(*) from dtf_orders o where o.client_id = p.id and o.status not in ('rejected','cancelled')),
               'spent', coalesce((select sum(coalesce(o.amount_paid,0)) from dtf_orders o where o.client_id = p.id), 0),
               'debt', coalesce((select sum(dtf_order_due(o)) from dtf_orders o where o.client_id = p.id and o.status = 'delivered'), 0),
               'last_at', (select max(o.created_at) from dtf_orders o where o.client_id = p.id)) c
        from dtf_profiles p
        where p.role = 'client' and (q is null or p.full_name ilike '%' || q || '%' or p.phone ilike '%' || q || '%')
        limit 1000) t), '[]'::jsonb),
    'debt_total', coalesce((select sum(dtf_order_due(o)) from dtf_orders o where o.status = 'delivered'), 0));
end $$;

create or replace function public.dtf_client_detail(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if not (dtf_is_staff_admin() or dtf_my_role() = 'counter') then raise exception 'غير مسموح'; end if;
  return (select jsonb_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'wilaya', p.wilaya, 'commune', p.commune, 'address', p.address,
      'special_price', p.special_price, 'credit_allowed', p.credit_allowed, 'created_at', p.created_at,
      'debt', coalesce((select sum(dtf_order_due(o)) from dtf_orders o where o.client_id = p.id and o.status = 'delivered'), 0),
      'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'status', o.status, 'delivery_mode', o.delivery_mode,
                 'meters', o.billed_meters, 'total', coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0), 'paid', coalesce(o.amount_paid,0),
                 'due', dtf_order_due(o), 'created_at', o.created_at) order by o.created_at desc) from dtf_orders o where o.client_id = p.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', y.amount, 'method', y.method, 'note', y.note, 'code', o.code, 'at', y.created_at,
                 'by', (select full_name from dtf_profiles where id = y.received_by)) order by y.created_at desc)
                 from dtf_payments y join dtf_orders o on o.id = y.order_id where o.client_id = p.id), '[]'::jsonb))
    from dtf_profiles p where p.id = p_client and p.role = 'client');
end $$;

-- Règlement d'une dette client : réparti sur les commandes livrées non soldées, de la plus ancienne à la plus récente.
create or replace function public.dtf_client_pay_debt(p_client uuid, p_amount numeric, p_method text default 'cash', p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare rest numeric := round(coalesce(p_amount, 0), 2); o record; part numeric; total_due numeric;
begin
  if not (dtf_is_staff_admin() or dtf_my_role() = 'counter') then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  select coalesce(sum(dtf_order_due(x)), 0) into total_due from dtf_orders x where x.client_id = p_client and x.status = 'delivered';
  if rest <= 0 then raise exception 'المبلغ غير صحيح'; end if;
  if rest > total_due + 0.001 then raise exception 'المبلغ أكبر من دَين الزبون (%)', total_due; end if;
  for o in select * from dtf_orders x where x.client_id = p_client and x.status = 'delivered' and dtf_order_due(x) > 0 order by x.created_at for update loop
    exit when rest <= 0;
    part := least(rest, dtf_order_due(o));
    insert into dtf_payments (order_id, amount, method, note, received_by) values (o.id, part, coalesce(nullif(p_method, ''), 'cash'), nullif(trim(coalesce(p_note, '')), ''), auth.uid());
    update dtf_orders set amount_paid = coalesce(amount_paid, 0) + part where id = o.id;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note) values (o.id, auth.uid(), o.status, o.status, 'تسديد دَين ' || part || ' دج');
    rest := rest - part;
  end loop;
  return dtf_client_detail(p_client);
end $$;

-- ===================== Relais R2 → PC de l'atelier =====================
alter table public.dtf_order_images
  add column if not exists relay_state text check (relay_state in ('pending','done')),
  add column if not exists relay_claimed_at timestamptz,
  add column if not exists relay_claimed_by text,
  add column if not exists relayed_at timestamptz,
  add column if not exists pc_path text,
  add column if not exists pc_host text,
  add column if not exists r2_deleted_at timestamptz,
  add column if not exists pc_deleted_at timestamptz;
update public.dtf_order_images set relay_state = 'pending' where storage = 'r2' and relay_state is null;

create or replace function public.dtf_relay_mark_trg()
returns trigger language plpgsql set search_path to 'public'
as $$ begin if new.storage = 'r2' and new.relay_state is null then new.relay_state := 'pending'; end if; return new; end $$;
create trigger dtf_relay_mark before insert on public.dtf_order_images for each row execute function public.dtf_relay_mark_trg();

-- Place encore occupée dans R2 (fichiers pas encore rapatriés) : limite 9 Go pour rester dans l'offre gratuite.
create or replace function public.dtf_r2_can_accept(p_size bigint)
returns boolean language sql stable security definer set search_path to 'public'
as $$ select coalesce((select sum(coalesce(file_size, 0)) from dtf_order_images where storage = 'r2' and r2_deleted_at is null), 0) + coalesce(p_size, 0) <= 9::bigint * 1024 * 1024 * 1024 $$;

create or replace function public.dtf_relay_claim(p_host text)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare r jsonb;
begin
  if coalesce(dtf_my_role() in ('admin','manager','printer'), false) is false then raise exception 'غير مسموح'; end if;
  with c as (
    update dtf_order_images x set relay_claimed_at = now(), relay_claimed_by = left(p_host, 80)
     where x.id in (select y.id from dtf_order_images y where y.storage = 'r2' and y.relay_state = 'pending' and y.r2_deleted_at is null
                      and (y.relay_claimed_at is null or y.relay_claimed_at < now() - interval '30 minutes' or y.relay_claimed_by = left(p_host, 80))
                    order by y.id limit 5 for update skip locked)
    returning x.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'key', c.storage_path, 'file_name', c.file_name, 'size', c.file_size,
           'order_id', o.id, 'code', o.code, 'client', p.full_name)), '[]'::jsonb) into r
    from c join dtf_orders o on o.id = c.order_id join dtf_profiles p on p.id = o.client_id;
  return r;
end $$;

create or replace function public.dtf_relay_done(p_image uuid, p_path text, p_host text)
returns void language plpgsql security definer set search_path to 'public'
as $$
begin
  if coalesce(dtf_my_role() in ('admin','manager','printer'), false) is false then raise exception 'غير مسموح'; end if;
  update dtf_order_images set relay_state = 'done', relayed_at = now(), pc_path = left(p_path, 400), pc_host = left(p_host, 80)
   where id = p_image and storage = 'r2';
end $$;

-- Le Worker supprime l'objet R2 seulement si le fichier est bien arrivé sur le PC.
create or replace function public.dtf_r2_can_delete(p_key text)
returns boolean language sql stable security definer set search_path to 'public'
as $$ select coalesce(dtf_my_role() in ('admin','manager','printer'), false)
         and exists (select 1 from dtf_order_images where storage_path = p_key and storage = 'r2' and relay_state = 'done') $$;
create or replace function public.dtf_r2_mark_deleted(p_key text)
returns void language plpgsql security definer set search_path to 'public'
as $$ begin if dtf_r2_can_delete(p_key) then update dtf_order_images set r2_deleted_at = now() where storage_path = p_key and r2_deleted_at is null; end if; end $$;

-- Fichiers à effacer du PC : commandes livrées/annulées depuis plus de p_days jours.
create or replace function public.dtf_relay_expired(p_host text, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if coalesce(dtf_my_role() in ('admin','manager','printer'), false) is false then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'path', i.pc_path))
    from dtf_order_images i join dtf_orders o on o.id = i.order_id
    where i.pc_path is not null and i.pc_deleted_at is null and i.pc_host = left(p_host, 80)
      and o.status in ('delivered', 'rejected', 'cancelled') and o.updated_at < now() - make_interval(days => greatest(coalesce(p_days, 30), 1))), '[]'::jsonb);
end $$;
create or replace function public.dtf_relay_local_deleted(p_ids uuid[])
returns void language plpgsql security definer set search_path to 'public'
as $$
begin
  if coalesce(dtf_my_role() in ('admin','manager','printer'), false) is false then raise exception 'غير مسموح'; end if;
  update dtf_order_images set pc_deleted_at = now() where id = any(p_ids) and pc_path is not null;
end $$;

-- Droits
revoke all on function public.dtf_supplier_debt(uuid), public.dtf_relay_mark_trg() from public, anon, authenticated;
grant execute on function public.dtf_supplier_save(uuid, text, text, text, text, boolean), public.dtf_supplier_purchase(uuid, text, numeric, numeric, numeric, numeric, text, text),
  public.dtf_supplier_pay(uuid, numeric, text), public.dtf_suppliers_board(), public.dtf_supplier_detail(uuid),
  public.dtf_clients_board(text), public.dtf_client_detail(uuid), public.dtf_client_pay_debt(uuid, numeric, text, text),
  public.dtf_r2_can_accept(bigint), public.dtf_relay_claim(text), public.dtf_relay_done(uuid, text, text), public.dtf_r2_can_delete(text),
  public.dtf_r2_mark_deleted(text), public.dtf_relay_expired(text, integer), public.dtf_relay_local_deleted(uuid[]), public.dtf_order_due(dtf_orders) to authenticated;
revoke execute on function public.dtf_supplier_save(uuid, text, text, text, text, boolean), public.dtf_supplier_purchase(uuid, text, numeric, numeric, numeric, numeric, text, text),
  public.dtf_supplier_pay(uuid, numeric, text), public.dtf_suppliers_board(), public.dtf_supplier_detail(uuid),
  public.dtf_clients_board(text), public.dtf_client_detail(uuid), public.dtf_client_pay_debt(uuid, numeric, text, text),
  public.dtf_r2_can_accept(bigint), public.dtf_relay_claim(text), public.dtf_relay_done(uuid, text, text), public.dtf_r2_can_delete(text),
  public.dtf_r2_mark_deleted(text), public.dtf_relay_expired(text, integer), public.dtf_relay_local_deleted(uuid[]) from public, anon;
grant all on function public.dtf_supplier_debt(uuid) to service_role;

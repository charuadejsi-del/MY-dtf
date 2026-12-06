-- 040 : Factures mensuelles (06/12/2026) — réservées à l'administration (admin + gérant), jamais visibles des clients.
-- • Seuls les clients choisis (« له فاتورة ») ont des factures.
-- • Une facture = un client + un mois, numéro F-AAAA-MM-NNN (NNN repart à 001 chaque mois).
-- • Modifiable tant qu'elle n'est pas « verrouillée » : commandes de n'importe quelle date (ex. début janvier
--   ajouté à décembre), date de facture libre, lignes manuelles, « reprise gratuite » (ligne à 0).
-- • Une commande n'appartient qu'à une seule facture.
-- • TVA activable par facture : activée ⇒ montant des commandes = HT, + 19 % ; désactivée ⇒ montant tel quel.

alter table public.dtf_profiles add column if not exists invoice_enabled boolean not null default false;

create table if not exists public.dtf_invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  period date not null,                       -- 1er jour du mois facturé
  seq int not null,
  client_id uuid not null references public.dtf_profiles(id),
  invoice_date date not null default current_date,
  tva_enabled boolean not null default false,
  tva_rate numeric not null default 19,
  status text not null default 'draft' check (status in ('draft', 'locked')),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by uuid,
  unique (period, seq)
);
create table if not exists public.dtf_invoice_orders (
  invoice_id uuid not null references public.dtf_invoices(id) on delete cascade,
  order_id uuid not null unique references public.dtf_orders(id) on delete cascade,
  free_redo boolean not null default false,  -- reprise gratuite : affichée, comptée 0
  added_at timestamptz not null default now(),
  primary key (invoice_id, order_id)
);
create table if not exists public.dtf_invoice_lines (
  id bigserial primary key,
  invoice_id uuid not null references public.dtf_invoices(id) on delete cascade,
  label text not null,
  amount numeric not null,                   -- négatif = remise
  created_at timestamptz not null default now()
);
alter table public.dtf_invoices enable row level security;
alter table public.dtf_invoice_orders enable row level security;
alter table public.dtf_invoice_lines enable row level security;
revoke all on public.dtf_invoices, public.dtf_invoice_orders, public.dtf_invoice_lines from anon, authenticated;
grant all on public.dtf_invoices, public.dtf_invoice_orders, public.dtf_invoice_lines to service_role;

create or replace function public.dtf_inv_guard(p_inv uuid, p_edit boolean default true)
returns public.dtf_invoices language plpgsql security definer set search_path to 'public' as $$
declare i dtf_invoices;
begin
  if not dtf_is_staff_admin() then raise exception 'الفواتير خاصة بالمدير والمسيّر'; end if;
  select * into i from dtf_invoices where id = p_inv for update;
  if not found then raise exception 'فاتورة غير موجودة'; end if;
  if p_edit and i.status = 'locked' then raise exception 'الفاتورة مقفلة نهائياً'; end if;
  return i;
end $$;

-- Empreinte d'une commande (fichiers + mètres) pour signaler les commandes identiques (« مكرّرة؟ »).
create or replace function public.dtf_order_fingerprint(p_order uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce((select string_agg(lower(coalesce(i.file_name, i.storage_path)) || 'x' || coalesce(i.quantity, 1), '|' order by lower(coalesce(i.file_name, i.storage_path)))
    from dtf_order_images i where i.order_id = p_order), '') || '#' || coalesce((select round(coalesce(billed_meters, final_length_cm / 100, estimated_length_cm / 100), 2)::text from dtf_orders where id = p_order), '')
$$;

create or replace function public.dtf_set_invoice_enabled(p_client uuid, p_on boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not dtf_is_staff_admin() then raise exception 'الفواتير خاصة بالمدير والمسيّر'; end if;
  update dtf_profiles set invoice_enabled = coalesce(p_on, false) where id = p_client and role = 'client';
  if not found then raise exception 'زبون غير موجود'; end if;
end $$;

-- Clients « له فاتورة » + commandes encore hors facture.
create or replace function public.dtf_invoice_clients()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not dtf_is_staff_admin() then raise exception 'الفواتير خاصة بالمدير والمسيّر'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'invoice_enabled', p.invoice_enabled,
      'open_orders', (select count(*) from dtf_orders o where o.client_id = p.id and o.status not in ('cancelled', 'rejected')
                        and not exists (select 1 from dtf_invoice_orders x where x.order_id = o.id)),
      'invoices', (select count(*) from dtf_invoices v where v.client_id = p.id)) order by p.invoice_enabled desc, p.full_name)
    from dtf_profiles p where p.role = 'client'), '[]'::jsonb);
end $$;

-- Nouvelle facture : rattache automatiquement les commandes du mois encore hors facture.
create or replace function public.dtf_invoice_create(p_client uuid, p_period date, p_date date default null)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare per date := date_trunc('month', coalesce(p_period, current_date))::date; n int; inv uuid;
begin
  if not dtf_is_staff_admin() then raise exception 'الفواتير خاصة بالمدير والمسيّر'; end if;
  if not exists (select 1 from dtf_profiles where id = p_client and role = 'client' and invoice_enabled) then
    raise exception 'هذا الزبون ليس له فاتورة — فعّل «له فاتورة» في بطاقته أولاً'; end if;
  perform pg_advisory_xact_lock(hashtext('dtf_invoice_' || per::text));
  select coalesce(max(seq), 0) + 1 into n from dtf_invoices where period = per;
  insert into dtf_invoices (number, period, seq, client_id, invoice_date)
    values (format('F-%s-%s', to_char(per, 'YYYY-MM'), lpad(n::text, 3, '0')), per, n, p_client,
            coalesce(p_date, least((per + interval '1 month - 1 day')::date, current_date)))
    returning id into inv;
  insert into dtf_invoice_orders (invoice_id, order_id)
    select inv, o.id from dtf_orders o
    where o.client_id = p_client and o.status not in ('cancelled', 'rejected')
      and o.created_at >= per and o.created_at < per + interval '1 month'
      and not exists (select 1 from dtf_invoice_orders x where x.order_id = o.id);
  return inv;
end $$;

create or replace function public.dtf_invoice_detail(p_inv uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare i dtf_invoices; c dtf_profiles; rows jsonb; lines jsonb; sub numeric; lsum numeric; base numeric; tva numeric; paid numeric;
begin
  if not dtf_is_staff_admin() then raise exception 'الفواتير خاصة بالمدير والمسيّر'; end if;
  select * into i from dtf_invoices where id = p_inv; if not found then raise exception 'فاتورة غير موجودة'; end if;
  select * into c from dtf_profiles where id = i.client_id;
  select coalesce(jsonb_agg(r order by (r->>'created_at')), '[]'::jsonb) into rows from (
    select jsonb_build_object('order_id', o.id, 'code', o.code, 'created_at', o.created_at, 'status', o.status,
      'meters', coalesce(o.billed_meters, round(coalesce(o.final_length_cm, o.estimated_length_cm, 0) / 100, 2)),
      'price_per_meter', o.price_per_meter, 'print_amount', coalesce(o.print_amount, 0), 'delivery_fee', coalesce(o.delivery_fee, 0),
      'amount', case when x.free_redo then 0 else coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0) end,
      'paid', coalesce(o.amount_paid, 0), 'free_redo', x.free_redo,
      'files', (select string_agg(coalesce(im.file_name, 'ملف'), ' · ' order by im.created_at) from dtf_order_images im where im.order_id = o.id),
      'duplicate', exists (select 1 from dtf_invoice_orders y join dtf_orders o2 on o2.id = y.order_id
                           where y.invoice_id = i.id and o2.id <> o.id and dtf_order_fingerprint(o2.id) = dtf_order_fingerprint(o.id)
                             and dtf_order_fingerprint(o.id) not like '#%')) r
    from dtf_invoice_orders x join dtf_orders o on o.id = x.order_id where x.invoice_id = i.id) t;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label, 'amount', amount) order by id), '[]'::jsonb), coalesce(sum(amount), 0)
    into lines, lsum from dtf_invoice_lines where invoice_id = i.id;
  select coalesce(sum((e->>'amount')::numeric), 0), coalesce(sum((e->>'paid')::numeric), 0) into sub, paid from jsonb_array_elements(rows) e;
  base := sub + lsum;
  tva := case when i.tva_enabled then round(base * i.tva_rate / 100, 2) else 0 end;
  return jsonb_build_object('invoice', to_jsonb(i), 'client', jsonb_build_object('id', c.id, 'name', c.full_name, 'phone', c.phone,
      'wilaya', c.wilaya, 'commune', c.commune, 'address', c.address),
    'orders', rows, 'lines', lines,
    'totals', jsonb_build_object('orders', sub, 'lines', lsum, 'base', base, 'tva', tva, 'total', base + tva, 'paid', paid, 'remaining', greatest(base + tva - paid, 0)),
    'candidates', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'code', o.code, 'created_at', o.created_at, 'status', o.status,
        'amount', coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0)) order by o.created_at desc)
      from dtf_orders o where o.client_id = i.client_id and o.status not in ('cancelled', 'rejected')
        and not exists (select 1 from dtf_invoice_orders x where x.order_id = o.id)), '[]'::jsonb));
end $$;

create or replace function public.dtf_invoice_list(p_client uuid default null, p_period date default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not dtf_is_staff_admin() then raise exception 'الفواتير خاصة بالمدير والمسيّر'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'number', v.number, 'period', v.period, 'invoice_date', v.invoice_date,
      'status', v.status, 'tva_enabled', v.tva_enabled, 'client_id', v.client_id, 'client', p.full_name,
      'orders', (select count(*) from dtf_invoice_orders x where x.invoice_id = v.id),
      'total', (dtf_invoice_detail(v.id) -> 'totals' ->> 'total')::numeric) order by v.period desc, v.seq desc)
    from dtf_invoices v join dtf_profiles p on p.id = v.client_id
    where (p_client is null or v.client_id = p_client) and (p_period is null or v.period = date_trunc('month', p_period)::date)), '[]'::jsonb);
end $$;

create or replace function public.dtf_invoice_add_order(p_inv uuid, p_order uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare i dtf_invoices := dtf_inv_guard(p_inv);
begin
  if not exists (select 1 from dtf_orders where id = p_order and client_id = i.client_id) then raise exception 'هذه الطلبية ليست لهذا الزبون'; end if;
  if exists (select 1 from dtf_invoice_orders where order_id = p_order) then
    raise exception 'الطلبية موجودة في فاتورة %', (select v.number from dtf_invoice_orders x join dtf_invoices v on v.id = x.invoice_id where x.order_id = p_order); end if;
  insert into dtf_invoice_orders (invoice_id, order_id) values (p_inv, p_order);
end $$;

create or replace function public.dtf_invoice_remove_order(p_inv uuid, p_order uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare i dtf_invoices := dtf_inv_guard(p_inv);
begin delete from dtf_invoice_orders where invoice_id = p_inv and order_id = p_order; end $$;

create or replace function public.dtf_invoice_set_free(p_inv uuid, p_order uuid, p_free boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
declare i dtf_invoices := dtf_inv_guard(p_inv);
begin update dtf_invoice_orders set free_redo = coalesce(p_free, false) where invoice_id = p_inv and order_id = p_order; end $$;

create or replace function public.dtf_invoice_update(p_inv uuid, p_date date default null, p_tva boolean default null, p_note text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare i dtf_invoices := dtf_inv_guard(p_inv);
begin
  update dtf_invoices set invoice_date = coalesce(p_date, invoice_date), tva_enabled = coalesce(p_tva, tva_enabled),
    note = case when p_note is null then note else nullif(trim(p_note), '') end where id = p_inv;
end $$;

create or replace function public.dtf_invoice_add_line(p_inv uuid, p_label text, p_amount numeric)
returns void language plpgsql security definer set search_path to 'public' as $$
declare i dtf_invoices := dtf_inv_guard(p_inv);
begin
  if nullif(trim(coalesce(p_label, '')), '') is null or p_amount is null then raise exception 'اكتب الوصف والمبلغ'; end if;
  insert into dtf_invoice_lines (invoice_id, label, amount) values (p_inv, trim(p_label), p_amount);
end $$;

create or replace function public.dtf_invoice_remove_line(p_line bigint)
returns void language plpgsql security definer set search_path to 'public' as $$
declare inv uuid; i dtf_invoices;
begin
  select invoice_id into inv from dtf_invoice_lines where id = p_line; if inv is null then return; end if;
  i := dtf_inv_guard(inv); delete from dtf_invoice_lines where id = p_line;
end $$;

create or replace function public.dtf_invoice_lock(p_inv uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare i dtf_invoices := dtf_inv_guard(p_inv);
begin
  if not exists (select 1 from dtf_invoice_orders where invoice_id = p_inv) and not exists (select 1 from dtf_invoice_lines where invoice_id = p_inv) then
    raise exception 'الفاتورة فارغة'; end if;
  update dtf_invoices set status = 'locked', locked_at = now(), locked_by = auth.uid() where id = p_inv;
end $$;

-- Suppression d'un brouillon seulement (les commandes redeviennent libres).
create or replace function public.dtf_invoice_delete(p_inv uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare i dtf_invoices := dtf_inv_guard(p_inv);
begin delete from dtf_invoices where id = p_inv; end $$;

revoke all on function public.dtf_inv_guard(uuid, boolean), public.dtf_order_fingerprint(uuid) from public, anon, authenticated;
revoke all on function public.dtf_set_invoice_enabled(uuid, boolean), public.dtf_invoice_clients(), public.dtf_invoice_create(uuid, date, date),
  public.dtf_invoice_detail(uuid), public.dtf_invoice_list(uuid, date), public.dtf_invoice_add_order(uuid, uuid), public.dtf_invoice_remove_order(uuid, uuid),
  public.dtf_invoice_set_free(uuid, uuid, boolean), public.dtf_invoice_update(uuid, date, boolean, text), public.dtf_invoice_add_line(uuid, text, numeric),
  public.dtf_invoice_remove_line(bigint), public.dtf_invoice_lock(uuid), public.dtf_invoice_delete(uuid) from public, anon;
grant execute on function public.dtf_set_invoice_enabled(uuid, boolean), public.dtf_invoice_clients(), public.dtf_invoice_create(uuid, date, date),
  public.dtf_invoice_detail(uuid), public.dtf_invoice_list(uuid, date), public.dtf_invoice_add_order(uuid, uuid), public.dtf_invoice_remove_order(uuid, uuid),
  public.dtf_invoice_set_free(uuid, uuid, boolean), public.dtf_invoice_update(uuid, date, boolean, text), public.dtf_invoice_add_line(uuid, text, numeric),
  public.dtf_invoice_remove_line(bigint), public.dtf_invoice_lock(uuid), public.dtf_invoice_delete(uuid) to authenticated;

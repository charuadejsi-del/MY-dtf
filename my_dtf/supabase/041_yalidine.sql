-- 041 : Livraison Yalidine (06/12/2026) — tarifs par commune, bureaux (stop desk), clés privées, tentatives, bordereau.
alter table public.dtf_ship_communes add column if not exists home numeric;
alter table public.dtf_ship_communes add column if not exists desk numeric;
alter table public.dtf_ship_communes add column if not exists commune_id int;

create table if not exists public.dtf_ship_centers (
  center_id int primary key,
  name text not null,
  address text,
  commune_name text,
  wilaya_code int,
  carrier text not null default 'yalidine',
  updated_at timestamptz not null default now()
);
alter table public.dtf_ship_centers enable row level security;
drop policy if exists "lecture bureaux" on public.dtf_ship_centers;
create policy "lecture bureaux" on public.dtf_ship_centers for select to anon, authenticated using (true);
grant select on public.dtf_ship_centers to anon, authenticated;

-- Clés API saisies par l'administrateur dans le site : lisibles uniquement par le serveur (service role).
create table if not exists public.dtf_ship_keys (
  carrier text primary key,
  api_id text,
  api_token text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.dtf_ship_keys enable row level security;
revoke all on public.dtf_ship_keys from anon, authenticated;

alter table public.dtf_ship_config add column if not exists yalidine_from text not null default 'Alger';

alter table public.dtf_orders add column if not exists ship_attempts int not null default 0;
alter table public.dtf_orders add column if not exists ship_reason text;
alter table public.dtf_orders add column if not exists ship_label_url text;
alter table public.dtf_orders add column if not exists ship_fee numeric;
alter table public.dtf_orders add column if not exists ship_center_id int;

-- Création de commande : avec Yalidine le prix de livraison est payé par le client à la société
-- (ajouté par Yalidine), il n'entre donc pas dans le montant de la commande ; il est gardé à titre indicatif (ship_fee).
create or replace function public.dtf_create_order(p_estimated_length_cm numeric, p_delivery_mode public.dtf_delivery_mode, p_delivery_fee numeric,
  p_ship_name text, p_ship_phone text, p_ship_wilaya text, p_ship_commune text, p_ship_address text, p_note text, p_kind text default 'design')
returns public.dtf_orders language plpgsql security definer set search_path to 'public' as $function$
declare p record; o dtf_orders; wc int; fee numeric := 0; r dtf_ship_rates; cm dtf_ship_communes; yal boolean; est numeric;
begin
  if dtf_my_role() is distinct from 'client' then raise exception 'Compte client requis'; end if;
  if coalesce(p_kind, 'design') not in ('design', 'ready') then raise exception 'نوع طلبية غير صالح'; end if;
  select * into p from dtf_price(p_estimated_length_cm, auth.uid());
  select default_carrier = 'yalidine' into yal from dtf_ship_config where id = 1;
  if p_delivery_mode <> 'pickup' then
    wc := dtf_wilaya_code(p_ship_wilaya);
    select * into r from dtf_ship_rates where wilaya_code = wc;
    select * into cm from dtf_ship_communes where wilaya_code = wc and lower(name) = lower(trim(coalesce(p_ship_commune, ''))) limit 1;
    est := coalesce(case when p_delivery_mode = 'stopdesk' then coalesce(cm.desk, r.desk) else coalesce(cm.home, r.home) end, 0);
    fee := case when coalesce(yal, false) then 0 else est end;
  end if;
  insert into dtf_orders (client_id, estimated_length_cm, price_per_meter, billed_meters,
    print_amount, delivery_mode, delivery_fee, ship_name, ship_phone, ship_wilaya, ship_commune, ship_address, client_note, ship_wilaya_code, order_kind, ship_fee)
  values (auth.uid(), p_estimated_length_cm, p.price_per_meter, p.billed_meters, p.print_amount, p_delivery_mode, fee,
    p_ship_name, p_ship_phone, p_ship_wilaya, p_ship_commune, p_ship_address, p_note, wc, coalesce(p_kind, 'design'), nullif(est, 0))
  returning * into o;
  return o;
end $function$;

-- Le serveur (service role) doit pouvoir lire / écrire ces tables.
grant all on public.dtf_ship_keys, public.dtf_ship_centers to service_role;
grant all on public.dtf_ship_communes, public.dtf_ship_rates, public.dtf_ship_config to service_role;

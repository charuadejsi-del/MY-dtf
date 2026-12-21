-- 114 — Prix spécial PAR CLIENT et PAR SERVICE (DTF, UV DTF, UV DTF TPU, SUBLIMATION, AUTOCOLANT…).
-- Le calcul reste côté serveur (dtf_price) : un client ne peut ni lire les prix des autres ni modifier le sien.
-- L'ancien prix spécial unique (dtf_profiles.special_price) devient le prix spécial DTF ; il reste synchronisé
-- pour les anciens écrans. Les commandes existantes ne changent pas.

create table if not exists public.dtf_client_service_prices (
  client_id uuid not null references public.dtf_profiles(id) on delete cascade,
  service_id text not null,
  price numeric(10,2) not null check (price > 0 and price <= 1000000),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (client_id, service_id)
);
alter table public.dtf_client_service_prices enable row level security;
drop policy if exists csp_read on public.dtf_client_service_prices;
create policy csp_read on public.dtf_client_service_prices for select to authenticated
  using (client_id = auth.uid() or public.dtf_is_staff_admin() or public.dtf_my_role() = 'counter');
revoke insert, update, delete on public.dtf_client_service_prices from anon, authenticated;
grant select on public.dtf_client_service_prices to authenticated;

-- Reprise : l'ancien prix spécial unique devient le prix spécial DTF.
insert into public.dtf_client_service_prices(client_id, service_id, price)
select id, 'dtf', special_price from public.dtf_profiles
where role = 'client' and special_price is not null and special_price > 0
on conflict (client_id, service_id) do nothing;

-- Écriture (admin / gérant avec le droit « special_price_edit »). p_price null = revenir au prix normal.
create or replace function public.dtf_set_client_service_price(p_client uuid, p_service text, p_price numeric)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform nexus_access_private.require_for(auth.uid(), 'special_price_edit');
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  if not exists (select 1 from dtf_profiles where id = p_client and role = 'client') then raise exception 'الزبون غير موجود'; end if;
  if coalesce(p_service, '') <> 'dtf' and not exists (select 1 from dtf_services where id = p_service) then raise exception 'خدمة غير معروفة'; end if;
  if p_price is not null and (p_price <= 0 or p_price > 1000000 or p_price <> round(p_price, 2)) then raise exception 'سعر غير صحيح'; end if;
  if p_price is null then
    delete from dtf_client_service_prices where client_id = p_client and service_id = p_service;
  else
    insert into dtf_client_service_prices(client_id, service_id, price, updated_at, updated_by)
    values (p_client, p_service, p_price, now(), auth.uid())
    on conflict (client_id, service_id) do update set price = excluded.price, updated_at = now(), updated_by = auth.uid();
  end if;
  if p_service = 'dtf' then update dtf_profiles set special_price = p_price where id = p_client; end if;
end $$;
revoke all on function public.dtf_set_client_service_price(uuid, text, numeric) from public, anon;
grant execute on function public.dtf_set_client_service_price(uuid, text, numeric) to authenticated;

-- L'ancien réglage unique écrit désormais le prix DTF (même règle de droits qu'avant).
create or replace function public.dtf_set_client_price(p_client uuid, p_price numeric)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.dtf_set_client_service_price(p_client, 'dtf', p_price);
end $$;

-- Prix d'un client pour tous les services (lecture admin / gérant / comptoir, ou le client lui-même).
create or replace function public.dtf_client_service_prices_of(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not (p_client = auth.uid() or dtf_is_staff_admin() or dtf_my_role() = 'counter') then raise exception 'غير مسموح'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'service_id', x.id, 'name', x.name, 'icon', x.icon, 'base', x.base,
      'special', (select price from dtf_client_service_prices c where c.client_id = p_client and c.service_id = x.id)
    ) order by x.sort, x.name), '[]'::jsonb)
    from (
      select 'dtf'::text id, coalesce((select name from dtf_services where id = 'dtf'), 'DTF') name,
             (select icon from dtf_services where id = 'dtf') icon, (select price_per_meter from dtf_settings where id = 1) base, -1 sort
      union all
      select id, name, icon, price_per_meter, coalesce(sort, 0) from dtf_services where active and id <> 'dtf'
    ) x);
end $$;
revoke all on function public.dtf_client_service_prices_of(uuid) from public, anon;
grant execute on function public.dtf_client_service_prices_of(uuid) to authenticated;

-- Le client connecté : { "dtf": 1300, "uvdtf": 1500, … } (uniquement ses prix spéciaux).
create or replace function public.dtf_my_service_prices()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(service_id, price), '{}'::jsonb) from dtf_client_service_prices where client_id = auth.uid()
$$;
revoke all on function public.dtf_my_service_prices() from public, anon;
grant execute on function public.dtf_my_service_prices() to authenticated;

-- Calcul du prix : le prix spécial du client s'applique maintenant à TOUS les services.
create or replace function public.dtf_price(p_length_cm numeric, p_client uuid, p_service text default 'dtf')
returns table(billed_meters numeric, print_amount numeric, price_per_meter numeric)
language plpgsql stable security definer set search_path to 'public' as $$
declare s dtf_settings; v dtf_services; m numeric; ppm numeric; sp numeric; tiers jsonb; base numeric; mn numeric;
begin
  select * into s from dtf_settings where id = 1;
  m := p_length_cm / 100;
  if s.meter_rounding_step > 0 then m := ceil(m / s.meter_rounding_step - 1e-9) * s.meter_rounding_step; end if;
  if coalesce(p_service, 'dtf') = 'dtf' then
    tiers := s.price_tiers; base := s.price_per_meter; mn := s.min_order_amount;
  else
    select * into v from dtf_services where id = p_service;
    if v.id is null then raise exception 'خدمة غير معروفة'; end if;
    tiers := v.price_tiers; base := v.price_per_meter; mn := v.min_order_amount;
  end if;
  if p_client is not null and (p_client = auth.uid() or dtf_my_role() <> 'client') then
    select c.price into sp from dtf_client_service_prices c where c.client_id = p_client and c.service_id = coalesce(p_service, 'dtf');
    if sp is null and coalesce(p_service, 'dtf') = 'dtf' then select special_price into sp from dtf_profiles where id = p_client; end if;
  end if;
  ppm := coalesce(sp,
    (select (t->>'price')::numeric from jsonb_array_elements(coalesce(tiers, '[]'::jsonb)) t
      where (t->>'min_m')::numeric <= m + 1e-9 order by (t->>'min_m')::numeric desc limit 1),
    base);
  return query select round(m, 3), round(greatest(m * ppm, coalesce(mn, 0))), ppm;
end $$;

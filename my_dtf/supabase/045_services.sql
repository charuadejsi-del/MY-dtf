-- 045 : services de l'atelier (DTF, UV DTF, UV DTF TPU…) : prix au mètre par service, commandes et machines par service.
create table if not exists public.dtf_services (
  id text primary key,
  name text not null,
  description text,
  icon text,
  price_per_meter numeric not null default 0,
  min_order_amount numeric not null default 0,
  price_tiers jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.dtf_services enable row level security;
drop policy if exists "services lecture" on public.dtf_services;
create policy "services lecture" on public.dtf_services for select to anon, authenticated using (true);
drop policy if exists "services admin" on public.dtf_services;
create policy "services admin" on public.dtf_services for all to authenticated using (dtf_my_role() = 'admin') with check (dtf_my_role() = 'admin');
grant select on public.dtf_services to anon, authenticated;
grant insert, update, delete on public.dtf_services to authenticated;
grant all on public.dtf_services to service_role;

-- DTF : ses prix restent ceux des réglages (section « الأسعار »). Les services UV restent masqués tant qu'aucun prix n'est saisi.
insert into public.dtf_services (id, name, description, icon, active, sort) values
  ('dtf', 'DTF', 'طباعة على الفيلم للملابس', '👕', true, 1),
  ('uvdtf', 'UV DTF', 'ملصقات UV للأسطح الصلبة', '✨', false, 2),
  ('uvtpu', 'UV DTF TPU', 'أشكال ثلاثية الأبعاد بارزة', '🧊', false, 3)
on conflict (id) do nothing;

alter table public.dtf_orders add column if not exists service_id text not null default 'dtf' references public.dtf_services(id);
alter table public.dtf_machines add column if not exists service_id text not null default 'dtf' references public.dtf_services(id);
update public.dtf_machines set service_id = 'uvtpu' where name ilike '%tpu%';
update public.dtf_machines set service_id = 'uvdtf' where name ilike '%uv%' and name not ilike '%tpu%';

-- Prix d'une longueur pour un service. DTF : réglages + prix spécial du client ; autres : prix du service.
drop function if exists public.dtf_price(numeric, uuid);
create or replace function public.dtf_price(p_length_cm numeric, p_client uuid, p_service text default 'dtf')
returns table(billed_meters numeric, print_amount numeric, price_per_meter numeric)
language plpgsql stable security definer set search_path to 'public' as $function$
declare s dtf_settings; v dtf_services; m numeric; ppm numeric; sp numeric; tiers jsonb; base numeric; mn numeric;
begin
  select * into s from dtf_settings where id = 1;
  m := p_length_cm / 100;
  if s.meter_rounding_step > 0 then m := ceil(m / s.meter_rounding_step - 1e-9) * s.meter_rounding_step; end if;
  if coalesce(p_service, 'dtf') = 'dtf' then
    tiers := s.price_tiers; base := s.price_per_meter; mn := s.min_order_amount;
    if p_client is not null and (p_client = auth.uid() or dtf_my_role() <> 'client') then
      select special_price into sp from dtf_profiles where id = p_client;
    end if;
  else
    select * into v from dtf_services where id = p_service;
    if v.id is null then raise exception 'خدمة غير معروفة'; end if;
    tiers := v.price_tiers; base := v.price_per_meter; mn := v.min_order_amount;
  end if;
  ppm := coalesce(sp,
    (select (t->>'price')::numeric from jsonb_array_elements(coalesce(tiers, '[]'::jsonb)) t
      where (t->>'min_m')::numeric <= m + 1e-9 order by (t->>'min_m')::numeric desc limit 1),
    base);
  return query select round(m, 3), round(greatest(m * ppm, coalesce(mn, 0))), ppm;
end $function$;

-- Création de commande : service choisi (actif) ; calcul côté serveur.
drop function if exists public.dtf_create_order(numeric, public.dtf_delivery_mode, numeric, text, text, text, text, text, text, text);
create or replace function public.dtf_create_order(p_estimated_length_cm numeric, p_delivery_mode public.dtf_delivery_mode, p_delivery_fee numeric,
  p_ship_name text, p_ship_phone text, p_ship_wilaya text, p_ship_commune text, p_ship_address text, p_note text, p_kind text default 'design', p_service text default 'dtf')
returns public.dtf_orders language plpgsql security definer set search_path to 'public' as $function$
declare p record; o dtf_orders; wc int; fee numeric := 0; r dtf_ship_rates; cm dtf_ship_communes; yal boolean; est numeric; svc text := coalesce(nullif(p_service, ''), 'dtf');
begin
  if dtf_my_role() is distinct from 'client' then raise exception 'Compte client requis'; end if;
  if coalesce(p_kind, 'design') not in ('design', 'ready') then raise exception 'نوع طلبية غير صالح'; end if;
  if not exists (select 1 from dtf_services where id = svc and active) then raise exception 'هذه الخدمة غير متوفرة حالياً'; end if;
  select * into p from dtf_price(p_estimated_length_cm, auth.uid(), svc);
  select default_carrier = 'yalidine' into yal from dtf_ship_config where id = 1;
  if p_delivery_mode <> 'pickup' then
    wc := dtf_wilaya_code(p_ship_wilaya);
    select * into r from dtf_ship_rates where wilaya_code = wc;
    select * into cm from dtf_ship_communes where wilaya_code = wc and lower(name) = lower(trim(coalesce(p_ship_commune, ''))) limit 1;
    est := coalesce(case when p_delivery_mode = 'stopdesk' then coalesce(cm.desk, r.desk) else coalesce(cm.home, r.home) end, 0);
    fee := case when coalesce(yal, false) then 0 else est end;
  end if;
  insert into dtf_orders (client_id, estimated_length_cm, price_per_meter, billed_meters,
    print_amount, delivery_mode, delivery_fee, ship_name, ship_phone, ship_wilaya, ship_commune, ship_address, client_note, ship_wilaya_code, order_kind, ship_fee, service_id)
  values (auth.uid(), p_estimated_length_cm, p.price_per_meter, p.billed_meters, p.print_amount, p_delivery_mode, fee,
    p_ship_name, p_ship_phone, p_ship_wilaya, p_ship_commune, p_ship_address, p_note, wc, coalesce(p_kind, 'design'), nullif(est, 0), svc)
  returning * into o;
  return o;
end $function$;
grant execute on function public.dtf_create_order(numeric, public.dtf_delivery_mode, numeric, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.dtf_price(numeric, uuid, text) to authenticated, anon;

-- Recalculs (longueur réelle) au prix du service de la commande ; bon et facture affichent le service.
do $$
declare f record; d text;
begin
  for f in select * from (values
      ('dtf_design_done(uuid,numeric)', 'declare p record; cl uuid;', 'declare p record; cl uuid; svc text;'),
      ('dtf_design_done(uuid,numeric)', 'select client_id into cl from dtf_orders where id = p_order;', 'select client_id, service_id into cl, svc from dtf_orders where id = p_order;'),
      ('dtf_design_done(uuid,numeric)', 'dtf_price(p_final_length_cm, cl)', 'dtf_price(p_final_length_cm, cl, coalesce(svc, ''dtf''))'),
      ('dtf_run_order_trg()', 'dtf_price(cm, o.client_id)', 'dtf_price(cm, o.client_id, o.service_id)'),
      ('dtf_slip_card(uuid)', '''code'', o.code,', '''code'', o.code, ''service'', (select name from dtf_services where id = o.service_id),'),
      ('dtf_invoice_detail(uuid)', '''code'', o.code, ''created_at'', o.created_at, ''status'', o.status,', '''code'', o.code, ''created_at'', o.created_at, ''status'', o.status, ''service'', (select name from dtf_services where id = o.service_id),'),
      ('dtf_counter_card(uuid)', '''code'', o.code,', '''code'', o.code, ''service'', (select name from dtf_services where id = o.service_id),')
    ) v(fn, a, b) loop
    d := pg_get_functiondef(('public.' || f.fn)::regprocedure);
    if position(f.b in d) = 0 and position(f.a in d) > 0 then execute replace(d, f.a, f.b);
    elsif position(f.a in d) = 0 and position(f.b in d) = 0 then raise warning 'patch introuvable: % / %', f.fn, left(f.a, 40); end if;
  end loop;
end $$;

-- Machine → service (admin / gérant)
create or replace function public.dtf_set_machine_service(p_machine uuid, p_service text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  if not exists (select 1 from dtf_services where id = p_service) then raise exception 'خدمة غير معروفة'; end if;
  update dtf_machines set service_id = p_service where id = p_machine;
end $$;
revoke all on function public.dtf_set_machine_service(uuid, text) from public, anon;
grant execute on function public.dtf_set_machine_service(uuid, text) to authenticated;

-- Service de chaque commande en cours (file de l'imprimeur, app équipe)
create or replace function public.dtf_work_services()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare r dtf_role := dtf_my_role();
begin
  if r is null or r = 'client' then raise exception 'Réservé au personnel'; end if;
  return coalesce((select jsonb_object_agg(o.id, coalesce(o.service_id, 'dtf')) from dtf_orders o
    where o.status in ('new','in_design','ready_to_print','printing','printed','ready_pickup','shipped')), '{}'::jsonb);
end $$;
revoke all on function public.dtf_work_services() from public, anon;
grant execute on function public.dtf_work_services() to authenticated;

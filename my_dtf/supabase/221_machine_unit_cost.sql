-- Coût d'un mètre par machine (film + poudre + encre + autre) et rapport de rentabilité automatique.
-- Additif : les anciennes tables/fonctions (machine_rates, machine_daily_costs, dtf_machine_material_report) restent intactes.
create table if not exists nexus_materials_private.machine_unit_costs(
 machine_id uuid not null references public.dtf_machines(id),
 effective_at timestamptz not null default clock_timestamp(),
 film_per_m numeric not null check(film_per_m>=0 and film_per_m<=100000),
 powder_g numeric not null check(powder_g>=0 and powder_g<=10000),
 powder_price_kg numeric not null check(powder_price_kg>=0 and powder_price_kg<=10000000),
 ink_ml numeric not null check(ink_ml>=0 and ink_ml<=10000),
 ink_price_l numeric not null check(ink_price_l>=0 and ink_price_l<=10000000),
 other_per_m numeric not null default 0 check(other_per_m>=0 and other_per_m<=100000),
 actor uuid not null,
 primary key(machine_id,effective_at)
);
alter table nexus_materials_private.machine_unit_costs enable row level security;
revoke all on nexus_materials_private.machine_unit_costs from public,anon,authenticated;

create or replace function public.dtf_machine_unit_cost_set(p_machine uuid,p_film numeric,p_powder_g numeric,p_powder_price numeric,p_ink_ml numeric,p_ink_price numeric,p_other numeric,p_all_same_service boolean default false) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer:=0; svc text;
begin
 if auth.uid() is null or public.dtf_my_role() is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501';end if;
 if exists(select 1 from unnest(array[p_film,p_powder_g,p_powder_price,p_ink_ml,p_ink_price,p_other])x where x is null or x<0) then raise exception 'تحقق من القيم';end if;
 select service_id into svc from public.dtf_machines where id=p_machine and active;
 if not found then raise exception 'آلة غير موجودة';end if;
 insert into nexus_materials_private.machine_unit_costs(machine_id,film_per_m,powder_g,powder_price_kg,ink_ml,ink_price_l,other_per_m,actor)
 select m.id,p_film,p_powder_g,p_powder_price,p_ink_ml,p_ink_price,p_other,auth.uid() from public.dtf_machines m
 where m.active and (m.id=p_machine or (p_all_same_service and m.service_id=svc));
 get diagnostics n=row_count;
 return n;
end$$;

create or replace function public.dtf_machine_profit_report(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or public.dtf_my_role() is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 -- Le coût d'un mètre utilise la dernière version saisie ; le coût porte sur les mètres des commandes du logiciel (comparables aux revenus) + les pertes.
 with cur as (
  select distinct on (machine_id) machine_id,film_per_m,powder_g,powder_price_kg,ink_ml,ink_price_l,other_per_m,
   film_per_m+powder_g*powder_price_kg/1000+ink_ml*ink_price_l/1000+other_per_m per_meter
  from nexus_materials_private.machine_unit_costs order by machine_id,effective_at desc
 ), mv as (
  select f.machine_id,coalesce(sum(f.meters) filter(where f.kind='print'),0) meters_print,coalesce(sum(f.meters) filter(where f.kind='waste'),0) meters_waste
  from public.dtf_film_moves f where f.kind in ('print','waste') and f.meters>0 and f.machine_id is not null
   and f.created_at>=p_from::timestamp at time zone 'Africa/Algiers' and f.created_at<(p_to+1)::timestamp at time zone 'Africa/Algiers' group by f.machine_id
 ), rev as (
  select o.machine_id,coalesce(sum(o.print_amount) filter(where o.print_amount>0),0) revenue,coalesce(sum(o.billed_meters),0) order_meters,
   coalesce(sum(o.billed_meters) filter(where coalesce(o.print_amount,0)<=0),0) unpriced_meters,count(*) orders
  from public.dtf_orders o where o.machine_id is not null and o.status in ('printed','ready_pickup','delivered') and o.print_finished_at is not null
   and o.print_finished_at>=p_from::timestamp at time zone 'Africa/Algiers' and o.print_finished_at<(p_to+1)::timestamp at time zone 'Africa/Algiers' group by o.machine_id
 )
 select jsonb_build_object('machines',coalesce((select jsonb_agg(to_jsonb(x) order by name) from (
  select m.id,m.name,m.service_id,
   coalesce(v.meters_print,0) meters_print,coalesce(v.meters_waste,0) meters_waste,coalesce(r.order_meters,0) order_meters,coalesce(r.orders,0) orders,
   greatest(coalesce(v.meters_print,0)-coalesce(r.order_meters,0),0) outside_meters,
   coalesce(r.revenue,0) revenue,coalesce(r.unpriced_meters,0) unpriced_meters,
   case when c.machine_id is not null then round((coalesce(r.order_meters,0)+coalesce(v.meters_waste,0))*c.per_meter,2) end cost,
   case when c.machine_id is not null then round(coalesce(r.revenue,0)-(coalesce(r.order_meters,0)+coalesce(v.meters_waste,0))*c.per_meter,2) end profit,
   (c.machine_id is not null) has_cost,
   case when c.machine_id is not null then jsonb_build_object('film_per_m',c.film_per_m,'powder_g',c.powder_g,'powder_price_kg',c.powder_price_kg,'ink_ml',c.ink_ml,'ink_price_l',c.ink_price_l,'other_per_m',c.other_per_m,'per_meter',c.per_meter) end unit_cost
  from public.dtf_machines m left join mv v on v.machine_id=m.id left join rev r on r.machine_id=m.id left join cur c on c.machine_id=m.id where m.active)x),'[]'::jsonb)) into result;
 return result;
end$$;
revoke all on function public.dtf_machine_unit_cost_set(uuid,numeric,numeric,numeric,numeric,numeric,numeric,boolean) from public,anon;
grant execute on function public.dtf_machine_unit_cost_set(uuid,numeric,numeric,numeric,numeric,numeric,numeric,boolean) to authenticated;
revoke all on function public.dtf_machine_profit_report(date,date) from public,anon;
grant execute on function public.dtf_machine_profit_report(date,date) to authenticated;

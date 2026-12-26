-- Type d'une machine pour l'écran « coût du mètre » : 'dtf' (film + poudre + encre) ou 'uv' (film + résine + encre).
-- Additif : une table à part ; sans ligne, le type par défaut vient du service (UV TPU / autocollant => uv, sinon dtf).
create table if not exists nexus_materials_private.machine_kinds(
 machine_id uuid primary key references public.dtf_machines(id),
 kind text not null check(kind in ('dtf','uv')),
 updated_at timestamptz not null default now(),
 actor uuid not null
);
alter table nexus_materials_private.machine_kinds enable row level security;
revoke all on nexus_materials_private.machine_kinds from public,anon,authenticated;

create or replace function public.dtf_machine_kind_set(p_machine uuid,p_kind text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or public.dtf_my_role() is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_kind is null or p_kind not in ('dtf','uv') then raise exception 'نوع غير صالح';end if;
 if not exists(select 1 from public.dtf_machines where id=p_machine and active) then raise exception 'آلة غير موجودة';end if;
 insert into nexus_materials_private.machine_kinds(machine_id,kind,actor) values(p_machine,p_kind,auth.uid())
 on conflict(machine_id) do update set kind=excluded.kind,updated_at=now(),actor=excluded.actor;
end$$;
revoke all on function public.dtf_machine_kind_set(uuid,text) from public,anon;
grant execute on function public.dtf_machine_kind_set(uuid,text) to authenticated;

CREATE OR REPLACE FUNCTION public.dtf_machine_profit_report(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or public.dtf_my_role() is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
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
   coalesce(k.kind,case when m.service_id in ('uvtpu','autouclant25j') then 'uv' else 'dtf' end) kind,
   coalesce(v.meters_print,0) meters_print,coalesce(v.meters_waste,0) meters_waste,coalesce(r.order_meters,0) order_meters,coalesce(r.orders,0) orders,
   greatest(coalesce(v.meters_print,0)-coalesce(r.order_meters,0),0) outside_meters,
   coalesce(r.revenue,0) revenue,coalesce(r.unpriced_meters,0) unpriced_meters,
   case when c.machine_id is not null then round((coalesce(r.order_meters,0)+coalesce(v.meters_waste,0))*c.per_meter,2) end cost,
   case when c.machine_id is not null then round(coalesce(r.revenue,0)-(coalesce(r.order_meters,0)+coalesce(v.meters_waste,0))*c.per_meter,2) end profit,
   (c.machine_id is not null) has_cost,
   case when c.machine_id is not null then jsonb_build_object('film_per_m',c.film_per_m,'powder_g',c.powder_g,'powder_price_kg',c.powder_price_kg,'ink_ml',c.ink_ml,'ink_price_l',c.ink_price_l,'other_per_m',c.other_per_m,'per_meter',c.per_meter) end unit_cost
  from public.dtf_machines m left join mv v on v.machine_id=m.id left join rev r on r.machine_id=m.id left join cur c on c.machine_id=m.id left join nexus_materials_private.machine_kinds k on k.machine_id=m.id where m.active)x),'[]'::jsonb)) into result;
 return result;
end$function$;

revoke all on function public.dtf_machine_profit_report(date,date) from public,anon;
grant execute on function public.dtf_machine_profit_report(date,date) to authenticated;

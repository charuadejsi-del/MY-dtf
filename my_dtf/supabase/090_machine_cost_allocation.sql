-- Versioned, opt-in material coefficients. The collector and legacy deductions are untouched.
create table nexus_materials_private.machine_rates(
 machine_id uuid not null references public.dtf_machines(id),material text not null references nexus_materials_private.reserve(material),
 effective_at timestamptz not null default clock_timestamp(),per_meter numeric not null check(per_meter>=0 and per_meter<=100),
 actor uuid not null,primary key(machine_id,material,effective_at)
);
alter table nexus_materials_private.machine_rates enable row level security;
revoke all on nexus_materials_private.machine_rates from public,anon,authenticated;
create function public.dtf_machine_material_rate(p_machine uuid,p_material text,p_rate numeric) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or public.dtf_my_role() is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_rate is null or p_rate<0 or p_rate>100 or p_rate<>round(p_rate,6) or not exists(select 1 from public.dtf_machines m where m.id=p_machine and m.active and m.service_id=nexus_materials_private.reserve_service(p_material)) then raise exception 'تحقق من المادة والآلة والمعامل';end if;
 insert into nexus_materials_private.machine_rates(machine_id,material,per_meter,actor) values(p_machine,p_material,p_rate,auth.uid());
end$$;
-- A daily validated allocation is a reporting attribution, not a second cash transaction.
create table nexus_materials_private.machine_daily_costs(
 machine_id uuid not null references public.dtf_machines(id),day date not null,
 revenue numeric not null check(revenue>=0),consumables numeric not null check(consumables>=0),
 labor numeric not null check(labor>=0),electricity numeric not null check(electricity>=0),
 maintenance numeric not null check(maintenance>=0),other numeric not null check(other>=0),
 evidence text not null,actor uuid not null,updated_at timestamptz not null default now(),
 primary key(machine_id,day)
);
alter table nexus_materials_private.machine_daily_costs enable row level security;
revoke all on nexus_materials_private.machine_daily_costs from public,anon,authenticated;
create function public.dtf_machine_daily_cost_save(p_machine uuid,p_day date,p_revenue numeric,p_consumables numeric,p_labor numeric,p_electricity numeric,p_maintenance numeric,p_other numeric,p_evidence text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or public.dtf_my_role() is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_day is null or p_day>(now() at time zone 'Africa/Algiers')::date or length(trim(coalesce(p_evidence,''))) not between 3 and 500 or not exists(select 1 from public.dtf_machines where id=p_machine) or exists(select 1 from unnest(array[p_revenue,p_consumables,p_labor,p_electricity,p_maintenance,p_other]) v where v is null or v<0 or v>1000000000000 or v<>round(v,2)) then raise exception 'تحقق من جميع المبالغ والمرجع';end if;
 insert into nexus_materials_private.machine_daily_costs(machine_id,day,revenue,consumables,labor,electricity,maintenance,other,evidence,actor)
 values(p_machine,p_day,p_revenue,p_consumables,p_labor,p_electricity,p_maintenance,p_other,trim(p_evidence),auth.uid())
 on conflict(machine_id,day) do update set revenue=excluded.revenue,consumables=excluded.consumables,labor=excluded.labor,electricity=excluded.electricity,maintenance=excluded.maintenance,other=excluded.other,evidence=excluded.evidence,actor=excluded.actor,updated_at=now();
end$$;
create function public.dtf_machine_material_report(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or public.dtf_my_role() is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 with moves as (
 select f.* from public.dtf_film_moves f where f.kind in ('print','waste') and f.meters>0 and f.created_at>=p_from::timestamp at time zone 'Africa/Algiers' and f.created_at<(p_to+1)::timestamp at time zone 'Africa/Algiers'
 ), rates as (
 select m.id machine_id,r.material,coalesce((select per_meter from nexus_materials_private.machine_rates x where x.machine_id=m.id and x.material=r.material order by effective_at desc limit 1),null) current_rate
 from public.dtf_machines m cross join nexus_materials_private.reserve r where m.service_id=nexus_materials_private.reserve_service(r.material)
 ), consumption as (
 select r.*,coalesce((select sum(f.meters*x.per_meter) from moves f join lateral(select per_meter from nexus_materials_private.machine_rates a where a.machine_id=f.machine_id and a.material=r.material and a.effective_at<=f.created_at order by effective_at desc limit 1)x on true where f.machine_id=r.machine_id),0) estimated,
 (select count(*) from moves f where f.machine_id=r.machine_id and not exists(select 1 from nexus_materials_private.machine_rates a where a.machine_id=f.machine_id and a.material=r.material and a.effective_at<=f.created_at)) missing_moves,
 coalesce((select sum(i.quantity) from nexus_materials_private.reserve_issues i where i.machine_id=r.machine_id and i.material=r.material and i.created_at>=p_from::timestamp at time zone 'Africa/Algiers' and i.created_at<(p_to+1)::timestamp at time zone 'Africa/Algiers'),0) issued
 from rates r
 ), film as (
 select f.machine_id,(f.created_at at time zone 'Africa/Algiers')::date as day,sum(f.meters) meters,coalesce(sum(f.meters*r.unit_price/nullif(r.length_m,0)) filter(where r.unit_price>0),0) cost,count(*) filter(where r.id is null or r.unit_price is null or r.unit_price<=0) missing
 from moves f left join public.dtf_rolls r on r.id=f.roll_id group by 1,2
 ), days as (
 select m.id machine_id,g::date as day from public.dtf_machines m cross join generate_series(p_from,p_to,interval '1 day')g
 ), totals as (
 select d.machine_id,coalesce(sum(f.cost),0) film_cost,coalesce(sum(f.missing),0) unpriced,
 count(*) filter(where f.machine_id is not null and a.machine_id is null) missing_days,
 count(a.machine_id) confirmed_days,
 sum(a.revenue) revenue,sum(a.consumables) consumables,sum(a.labor) labor,sum(a.electricity) electricity,sum(a.maintenance) maintenance,sum(a.other) other,
 sum(f.cost) filter(where a.machine_id is not null) confirmed_film,
 count(*) filter(where a.machine_id is not null and coalesce(f.missing,0)>0) confirmed_unpriced
 from days d left join film f on f.machine_id=d.machine_id and f.day=d.day
 left join nexus_materials_private.machine_daily_costs a on a.machine_id=d.machine_id and a.day=d.day group by d.machine_id
 )
 select jsonb_build_object('machines',coalesce((select jsonb_agg(to_jsonb(x) order by name) from (
 select m.id,m.name,m.service_id,m.active,t.*,case when t.confirmed_days>0 and t.missing_days=0 and t.confirmed_unpriced=0 then t.revenue-coalesce(t.confirmed_film,0)-t.consumables-t.labor-t.electricity-t.maintenance-t.other end net_profit,
 coalesce((select jsonb_agg(to_jsonb(c) order by material) from consumption c where c.machine_id=m.id),'[]'::jsonb) materials
 from public.dtf_machines m join totals t on t.machine_id=m.id)x),'[]'::jsonb),
 'allocations',coalesce((select jsonb_agg(to_jsonb(a) order by day desc) from nexus_materials_private.machine_daily_costs a where day between p_from and p_to),'[]'::jsonb)) into result;
 return result;
end$$;
revoke all on function public.dtf_machine_material_rate(uuid,text,numeric),public.dtf_machine_daily_cost_save(uuid,date,numeric,numeric,numeric,numeric,numeric,numeric,text),public.dtf_machine_material_report(date,date) from public,anon,authenticated;
grant execute on function public.dtf_machine_material_rate(uuid,text,numeric),public.dtf_machine_daily_cost_save(uuid,date,numeric,numeric,numeric,numeric,numeric,numeric,text),public.dtf_machine_material_report(date,date) to authenticated;
notify pgrst,'reload schema';

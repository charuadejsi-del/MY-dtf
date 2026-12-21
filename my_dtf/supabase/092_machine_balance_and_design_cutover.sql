-- Report an automatic calculated machine balance (issues minus configured consumption).
-- It is not a second deduction from physical warehouse reserve or the legacy stock.
create or replace function public.dtf_machine_material_report(p_from date,p_to date) returns jsonb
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
 coalesce((select sum(i.quantity) from nexus_materials_private.reserve_issues i where i.machine_id=r.machine_id and i.material=r.material and i.created_at>=p_from::timestamp at time zone 'Africa/Algiers' and i.created_at<(p_to+1)::timestamp at time zone 'Africa/Algiers'),0) issued,
 case when r.current_rate is not null then coalesce((select sum(i.quantity) from nexus_materials_private.reserve_issues i where i.machine_id=r.machine_id and i.material=r.material and i.created_at<(p_to+1)::timestamp at time zone 'Africa/Algiers'),0)-coalesce((select sum(f.meters*x.per_meter) from public.dtf_film_moves f join lateral(select per_meter from nexus_materials_private.machine_rates a where a.machine_id=f.machine_id and a.material=r.material and a.effective_at<=f.created_at order by effective_at desc limit 1)x on true where f.machine_id=r.machine_id and f.kind in ('print','waste') and f.meters>0 and f.created_at<(p_to+1)::timestamp at time zone 'Africa/Algiers'),0) end estimated_balance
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

-- Keep original billing when resuming an assessed partial print.
create or replace function public.dtf_design_file_publish(p_id uuid,p_length numeric,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare f nexus_design_private.files;o public.dtf_orders;
begin
 select * into f from nexus_design_private.files where id=p_id;
 if found and f.state='published' and f.actor=auth.uid() and nexus_design_private.can_order(f.order_id) then return;end if;
 if not found or not nexus_design_private.can_upload(f.order_id,f.kind) or f.actor<>auth.uid() then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into o from public.dtf_orders where id=f.order_id for update;
 select * into f from nexus_design_private.files where id=p_id for update;
 if f.state='published' then return;end if;
 if f.state<>'verified' then raise exception 'لم يتم تأكيد رفع الملف';end if;
 if f.kind='prepared' then
  if p_length is null or p_length<=0 then raise exception 'أدخل الطول الحقيقي';end if;
  if f.version>1 and exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) and p_length is distinct from o.final_length_cm then raise exception 'لا تغير الطول الكامل في طلبية الاسترجاع؛ راجع الطول المتبقي';end if;
  update nexus_design_private.files set state='published',published_at=now() where id=f.id;
  if f.version>1 and exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) then
   perform public.dtf_require_shift();
   update public.dtf_orders set printer_id=null,status='ready_to_print' where id=o.id and status='in_design';
   if not found then raise exception 'الطلبية لم تعد في مرحلة التصميم';end if;
  else perform public.dtf_design_done(o.id,p_length);end if;
 else
  if length(trim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'اكتب سبب التصحيح';end if;
  update nexus_design_private.files set state='published',published_at=now(),reason=trim(p_reason) where id=f.id;
  perform public.dtf_return_to_design(o.id,p_reason);
 end if;
end$$;

alter table nexus_design_private.config add column required_from timestamptz;
create function nexus_design_private.required_order(p_order uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(exists(select 1 from public.dtf_orders o cross join nexus_design_private.config c where o.id=p_order and c.required_from is not null and o.created_at>=c.required_from and o.order_kind='design' and o.order_type='print' and (o.order_source='app' or o.needs_design)),false)
$$;
revoke all on function nexus_design_private.required_order(uuid) from public,anon,authenticated;
create or replace function nexus_design_private.order_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare f nexus_design_private.files;
begin
 if new.status=old.status or (not nexus_design_private.required_order(old.id) and not exists(select 1 from nexus_design_private.files where order_id=old.id and state<>'abandoned')) then return new;end if;
 if old.status='in_design' and new.status='ready_to_print' then
  if not exists(select 1 from nexus_design_private.files a where a.order_id=old.id and a.kind='prepared' and a.state='published' and not exists(select 1 from nexus_design_private.files b where b.order_id=a.order_id and b.version=a.version and b.kind='return' and b.state='published')) then raise exception 'ارفع ملف التصميم النهائي وأرسله للطباعة أولاً';end if;
 elsif old.status='ready_to_print' and new.status='printing' then
  select * into f from nexus_design_private.files where order_id=old.id and kind='prepared' and state='published' order by version desc limit 1;
  if f.id is null or f.downloaded_at is null or (auth.uid() is distinct from f.download_actor and not public.dtf_is_staff_admin()) then raise exception 'نزّل آخر ملف جاهز للطباعة من برنامج Windows أولاً';end if;
 elsif old.status='ready_to_print' and new.status='new' then
  select * into f from nexus_design_private.files where order_id=old.id and kind='prepared' and state='published' order by version desc limit 1;
  if f.id is null or not exists(select 1 from nexus_design_private.files b where b.order_id=f.order_id and b.version=f.version and b.kind='return' and b.state='published') then raise exception 'ارفع الملف الأصلي المرفوض قبل إرجاع الطلبية';end if;
 end if;
 return new;
end$$;

notify pgrst,'reload schema';

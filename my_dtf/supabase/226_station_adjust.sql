-- Poste d'impression : copies et métrage modifiables par l'imprimeur, avant ou après l'impression, avec motif et trace.

-- Aperçu PDF : tout le personnel qui voit la commande (avant : administration seulement).
create or replace function public.dtf_preview_allowed(p_key text) returns boolean
language sql stable security definer set search_path to '' as $$
 select coalesce(auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','printer','designer') and exists(
  select 1 from public.dtf_order_images i where i.storage='r2' and i.storage_path=p_key and i.r2_deleted_at is null
   and coalesce(i.file_name,i.storage_path) ~* '\.(pdf|ai)$' and public.dtf_can_see_order(i.order_id)),false)
$$;
create or replace function public.dtf_preview_save(p_image uuid,p_path text) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager','printer','designer'),false)
  or not exists(select 1 from public.dtf_order_images i where i.id=p_image and public.dtf_can_see_order(i.order_id)) then
  raise exception 'غير مسموح' using errcode='42501';end if;
 if p_path is null or p_path !~ ('^'||auth.uid()::text||'/pdf-preview/[A-Za-z0-9_-]+\.webp$')
  or not exists(select 1 from storage.objects s where s.bucket_id='dtf-images' and s.name=p_path) then
  raise exception 'صورة المعاينة غير موجودة' using errcode='22023';end if;
 update public.dtf_order_images set thumb_path=p_path where id=p_image and thumb_path is null;
 return found;
end$$;

-- p_copies : [{"id":"<fichier>","q":10}]. p_apply=false : calcul seul, « why » dit pourquoi l'enregistrement serait refusé.
create or replace function public.dtf_station_adjust(p_order uuid,p_copies jsonb,p_length_m numeric,p_reason text default null,p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare o public.dtf_orders;old_m numeric;new_m numeric;amt numeric;mn numeric;why text;chg text;bad int;r record;
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager','printer'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_apply then perform public.dtf_require_shift();select * into o from public.dtf_orders where id=p_order for update;
 else select * into o from public.dtf_orders where id=p_order;end if;
 if o.id is null or not public.dtf_can_see_order(o.id) then raise exception 'الطلبية غير متاحة' using errcode='42501';end if;
 p_copies:=coalesce(p_copies,'[]'::jsonb);
 if jsonb_typeof(p_copies)<>'array' or jsonb_array_length(p_copies)>100 then raise exception 'عدد النسخ غير صحيح';end if;
 select count(*) into bad from jsonb_array_elements(p_copies) x left join public.dtf_order_images i on i.id=(x->>'id')::uuid and i.order_id=o.id
  where i.id is null or coalesce((x->>'q')::int,0) not between 1 and 10000;
 if bad>0 or (select count(distinct x->>'id') from jsonb_array_elements(p_copies) x)<>jsonb_array_length(p_copies) then raise exception 'عدد النسخ غير صحيح';end if;
 if p_length_m is null or p_length_m<=0 or p_length_m>100000 then raise exception 'أدخل المتراج الصحيح';end if;
 why:=case
  when nexus_group_private.is_draft(o.id) then 'الزبون لم يؤكد جميع ملفات الطلبية بعد'
  when o.status::text in ('cancelled','rejected') then 'الطلبية ملغاة'
  when o.status::text='printing' then 'انتظر انتهاء الطباعة ثم عدّل'
  when o.order_type<>'print' then 'طلبيات السلع تُحسب بالحبة'
  when o.needs_confirmation then 'أكّد الطلبية مع الزبون أولاً'
  when o.price_locked then 'سعر هذه الطلبية مقفل'
  when exists(select 1 from public.dtf_invoice_orders x join public.dtf_invoices v on v.id=x.invoice_id where x.order_id=o.id and v.status='locked') then 'الطلبية في فاتورة مقفلة'
  when exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) then 'طلبية استرجاع؛ راجع الجودة'
  when coalesce(o.price_per_meter,0)<=0 then 'سعر المتر غير محدد لهذه الطلبية' end;
 old_m:=coalesce(o.billed_meters,round(coalesce(o.final_length_cm,o.estimated_length_cm,0)/100,3));new_m:=round(p_length_m,3);
 select case when coalesce(o.service_id,'dtf')='dtf' then (select min_order_amount from public.dtf_settings where id=1) else (select min_order_amount from public.dtf_services where id=o.service_id) end into mn;
 amt:=round(greatest(p_length_m*coalesce(o.price_per_meter,0),coalesce(mn,0)));
 if why is null and amt+coalesce(o.delivery_fee,0)<coalesce(o.amount_paid,0) then why:='المبلغ الجديد أقل من المدفوع ('||o.amount_paid||' دج)';end if;
 select string_agg(coalesce(i.file_name,'ملف')||' من '||i.quantity||' إلى '||(x->>'q'),'، ') into chg
  from jsonb_array_elements(p_copies) x join public.dtf_order_images i on i.id=(x->>'id')::uuid where i.quantity<>(x->>'q')::int;
 if p_apply then
  if why is not null then raise exception '%',why;end if;
  if chg is null and new_m=old_m then raise exception 'لا يوجد تغيير';end if;
  if o.status::text not in ('new','in_design','ready_to_print') and length(trim(coalesce(p_reason,'')))<3 then raise exception 'اختر سبب التعديل';end if;
  for r in select (x->>'id')::uuid id,(x->>'q')::int q from jsonb_array_elements(p_copies) x loop
   update public.dtf_order_images set quantity=r.q where id=r.id and quantity<>r.q;end loop;
  if new_m<>old_m then
   update public.dtf_orders set billed_meters=new_m,print_amount=amt,
    estimated_length_cm=case when o.status::text='new' and o.final_length_cm is null then round(p_length_m*100,2) else estimated_length_cm end,
    final_length_cm=case when o.status::text='new' and o.final_length_cm is null then null else round(p_length_m*100,2) end where id=o.id;
  end if;
  insert into public.dtf_order_events(order_id,actor_id,from_status,to_status,note) values(o.id,auth.uid(),o.status,o.status,
   left(concat_ws('، ',case when chg is not null then 'تعديل النسخ: '||chg end,case when new_m<>old_m then 'المتراج '||old_m||' → '||new_m||' م، السعر '||coalesce(o.print_amount,0)||' → '||(select print_amount from public.dtf_orders where id=o.id)||' دج' end,
    case when nullif(trim(p_reason),'') is not null then 'السبب: '||left(trim(p_reason),200) end),900));
 end if;
 return jsonb_build_object('old_meters',old_m,'meters',new_m,'old_amount',o.print_amount,'why',why,'applied',p_apply,'price_per_meter',o.price_per_meter,'minimum',coalesce(mn,0),
  'amount',case when p_apply then (select print_amount from public.dtf_orders where id=o.id) when new_m=old_m then o.print_amount else amt+case when o.opt_cut then coalesce(o.opt_cut_fee,0) else 0 end end);
end$$;

-- Taille d'un fichier enregistré sans mesure (1 × 1 cm). Ne change ni le métrage ni le prix.
create or replace function public.dtf_station_set_size(p_image uuid,p_w numeric,p_h numeric) returns boolean
language plpgsql security definer set search_path to '' as $$
declare i public.dtf_order_images;
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager','printer','designer'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into i from public.dtf_order_images where id=p_image for update;
 if i.id is null or not public.dtf_can_see_order(i.order_id) then raise exception 'غير مسموح' using errcode='42501';end if;
 if i.width_cm>1 or i.height_cm>1 then raise exception 'مقاس هذا الملف مسجّل من قبل';end if;
 if p_w is null or p_h is null or p_w not between 0.5 and 200 or p_h not between 0.5 and 20000 or (p_w<=1 and p_h<=1) then raise exception 'المقاس غير صحيح';end if;
 update public.dtf_order_images set width_cm=round(p_w,2),height_cm=round(p_h,2) where id=i.id;
 insert into public.dtf_order_events(order_id,actor_id,from_status,to_status,note)
  select o.id,auth.uid(),o.status,o.status,'تسجيل مقاس '||coalesce(i.file_name,'الملف')||': '||round(p_w,2)||' × '||round(p_h,2)||' سم' from public.dtf_orders o where o.id=i.order_id;
 return true;
end$$;

revoke all on function public.dtf_preview_allowed(text),public.dtf_preview_save(uuid,text),public.dtf_station_adjust(uuid,jsonb,numeric,text,boolean),public.dtf_station_set_size(uuid,numeric,numeric) from public,anon,authenticated;
grant execute on function public.dtf_preview_allowed(text),public.dtf_preview_save(uuid,text),public.dtf_station_adjust(uuid,jsonb,numeric,text,boolean),public.dtf_station_set_size(uuid,numeric,numeric) to authenticated;

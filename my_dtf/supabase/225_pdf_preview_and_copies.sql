-- Aperçu des PDF dans l'admin + correction du nombre de copies (admin seulement).

-- Lecture d'un PDF/AI pour l'aperçu : administration seulement. Le téléchargement de l'original reste réservé à Windows.
create or replace function public.dtf_preview_allowed(p_key text) returns boolean
language sql stable security definer set search_path to '' as $$
 select coalesce(auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager') and exists(
  select 1 from public.dtf_order_images i where i.storage='r2' and i.storage_path=p_key and i.r2_deleted_at is null
   and coalesce(i.file_name,i.storage_path) ~* '\.(pdf|ai)$' and public.dtf_can_see_order(i.order_id)),false)
$$;

-- Enregistre l'image d'aperçu (déjà envoyée dans le dossier de l'utilisateur). Ne remplace jamais une miniature existante.
create or replace function public.dtf_preview_save(p_image uuid,p_path text) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager'),false)
  or not exists(select 1 from public.dtf_order_images i where i.id=p_image and public.dtf_can_see_order(i.order_id)) then
  raise exception 'غير مسموح' using errcode='42501';end if;
 if p_path is null or p_path !~ ('^'||auth.uid()::text||'/pdf-preview/[A-Za-z0-9_-]+\.webp$')
  or not exists(select 1 from storage.objects s where s.bucket_id='dtf-images' and s.name=p_path) then
  raise exception 'صورة المعاينة غير موجودة' using errcode='22023';end if;
 update public.dtf_order_images set thumb_path=p_path where id=p_image and thumb_path is null;
 return found;
end$$;

-- Nombre de copies d'un fichier : recalcule métrage et prix au tarif déjà fixé sur la commande.
-- p_apply=false : simple calcul (aucune écriture), pour montrer l'ancien et le nouveau prix.
create or replace function public.dtf_admin_set_copies(p_image uuid,p_quantity integer,p_length_cm numeric,p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare i public.dtf_order_images;o public.dtf_orders;old_m numeric;new_m numeric;amt numeric;mn numeric;step numeric;film numeric;gap numeric;area numeric;tall numeric;oid uuid;
begin
 if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'تعديل عدد النسخ للمدير فقط' using errcode='42501';end if;
 if p_quantity is null or p_quantity<1 or p_quantity>10000 then raise exception 'عدد النسخ يجب أن يكون بين 1 و10000';end if;
 select order_id into oid from public.dtf_order_images where id=p_image;
 select * into o from public.dtf_orders where id=oid for update;
 select * into i from public.dtf_order_images where id=p_image for update;
 if o.id is null or i.id is null then raise exception 'الملف غير موجود';end if;
 if nexus_group_private.is_draft(o.id) then raise exception 'الزبون لم يؤكد جميع ملفات الطلبية بعد';end if;
 if o.status::text in ('cancelled','rejected') then raise exception 'الطلبية ملغاة';end if;
 if o.status::text='printing' then raise exception 'انتظر انتهاء الطباعة ثم عدّل العدد';end if;
 if o.order_type<>'print' then raise exception 'طلبيات السلع تُحسب بالحبة';end if;
 if o.price_locked then raise exception 'سعر هذه الطلبية مقفل';end if;
 if exists(select 1 from public.dtf_invoice_orders x join public.dtf_invoices v on v.id=x.invoice_id where x.order_id=o.id and v.status='locked') then raise exception 'الطلبية في فاتورة مقفلة';end if;
 if exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) then raise exception 'طلبية استرجاع؛ راجع الجودة';end if;
 if coalesce(o.price_per_meter,0)<=0 then raise exception 'سعر المتر غير محدد لهذه الطلبية';end if;
 if exists(select 1 from public.dtf_order_images where order_id=o.id and (width_cm<=1 and height_cm<=1)) then raise exception 'مقاس أحد الملفات غير مسجّل، عدّل المتراج يدوياً';end if;
 select coalesce(film_width_cm,58),coalesce(gap_cm,0.4),coalesce(meter_rounding_step,0) into film,gap,step from public.dtf_settings where id=1;
 select sum(x.width_cm*x.height_cm*q),sum((greatest(x.width_cm,x.height_cm)+gap)*q) into area,tall
  from (select width_cm,height_cm,case when id=p_image then p_quantity else quantity end q from public.dtf_order_images where order_id=o.id) x;
 -- Garde-fou : la longueur calculée par l'écran doit être possible sur ce film.
 if p_length_cm is null or p_length_cm<area/(film+1)*0.98 or p_length_cm>tall+1 then raise exception 'المتراج المحسوب غير صحيح، حدّث الصفحة';end if;
 old_m:=coalesce(o.billed_meters,round(coalesce(o.final_length_cm,o.estimated_length_cm,0)/100,3));
 new_m:=p_length_cm/100;if step>0 then new_m:=ceil(new_m/step-1e-9)*step;end if;
 select case when coalesce(o.service_id,'dtf')='dtf' then (select min_order_amount from public.dtf_settings where id=1) else (select min_order_amount from public.dtf_services where id=o.service_id) end into mn;
 amt:=round(greatest(new_m*o.price_per_meter,coalesce(mn,0)));new_m:=round(new_m,3);
 if p_apply then
  if i.quantity=p_quantity then raise exception 'العدد لم يتغير';end if;
  if amt+coalesce(o.delivery_fee,0)<coalesce(o.amount_paid,0) then raise exception 'المبلغ الجديد أقل من المدفوع (% دج)',o.amount_paid;end if;
  update public.dtf_order_images set quantity=p_quantity where id=i.id;
  update public.dtf_orders set billed_meters=new_m,print_amount=amt,
   estimated_length_cm=case when o.final_length_cm is null then round(p_length_cm,2) else estimated_length_cm end,
   final_length_cm=case when o.final_length_cm is null then null else round(p_length_cm,2) end where id=o.id;
  insert into public.dtf_order_events(order_id,actor_id,from_status,to_status,note)
   values(o.id,auth.uid(),o.status,o.status,'تعديل عدد النسخ: '||coalesce(i.file_name,'ملف')||' من '||i.quantity||' إلى '||p_quantity||'، المتراج '||old_m||' → '||new_m||' م، السعر '||coalesce(o.print_amount,0)||' → '||(select print_amount from public.dtf_orders where id=o.id)||' دج');
 end if;
 return jsonb_build_object('old_quantity',i.quantity,'quantity',p_quantity,'old_meters',old_m,'billed_meters',new_m,'old_amount',o.print_amount,
  'print_amount',case when p_apply then (select print_amount from public.dtf_orders where id=o.id) else amt+case when o.opt_cut then coalesce(o.opt_cut_fee,0) else 0 end end,
  'price_per_meter',o.price_per_meter,'minimum',coalesce(mn,0),'applied',p_apply);
end$$;

revoke all on function public.dtf_preview_allowed(text),public.dtf_preview_save(uuid,text),public.dtf_admin_set_copies(uuid,integer,numeric,boolean) from public,anon,authenticated;
grant execute on function public.dtf_preview_allowed(text),public.dtf_preview_save(uuid,text),public.dtf_admin_set_copies(uuid,integer,numeric,boolean) to authenticated;

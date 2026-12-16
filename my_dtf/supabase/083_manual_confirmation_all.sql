-- 083: explicit confirmation for all new online orders, including trusted clients.
CREATE OR REPLACE FUNCTION public.dtf_order_confirmation_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
 if tg_op='INSERT' then
  new.needs_confirmation:=new.order_source<>'counter';
  new.confirmed_by:=null;new.confirmed_at:=null;new.confirm_note:=null;
 else
  if current_user in ('anon','authenticated') and (new.needs_confirmation,new.confirmed_by,new.confirmed_at,new.confirm_note) is distinct from (old.needs_confirmation,old.confirmed_by,old.confirmed_at,old.confirm_note) then raise exception 'غير مسموح بتعديل التأكيد مباشرة';end if;
  if old.needs_confirmation then
   if old.status='ready_to_print' and new.status='new' then raise exception 'أكّد الطلبية أو ارفضها قبل إرجاعها للتصميم';end if;
   if new.status='rejected' and new.status is distinct from old.status and new.needs_confirmation then raise exception 'استعمل رفض الطلبية غير المؤكدة مع السبب';end if;
   if new.status='in_design' and (new.status is distinct from old.status or new.designer_id is distinct from old.designer_id) then raise exception 'هذه الطلبية تحتاج تأكيداً قبل التصميم';end if;
   if current_user in ('anon','authenticated') and new.status is distinct from old.status and new.status in ('printing','printed','ready_pickup','shipped','delivered') then raise exception 'هذه الطلبية تحتاج تأكيداً قبل الطباعة';end if;
  end if;
 end if;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_confirmation_info(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager','printer','designer'),false) or not dtf_can_see_order(p_order) then raise exception 'غير مسموح';end if;
 return (select jsonb_build_object('needs_confirmation',o.needs_confirmation,'confirmed_by',o.confirmed_by,'confirmed_at',o.confirmed_at,'confirm_note',o.confirm_note,
 'confirmed_name',(select full_name from dtf_profiles where id=o.confirmed_by),'trusted',p.trusted,'service_id',o.service_id,
 'can_confirm',dtf_confirmation_allowed(o.id),'confirmation_has_files',exists(select 1 from dtf_order_images i where i.order_id=o.id),'client_phone',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then p.phone end,
 'client_name',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then p.full_name else split_part(p.full_name,' ',1) end,
 'client_code',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then p.client_code end,
 'confirmation_total',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0) end)
 from dtf_orders o join dtf_profiles p on p.id=o.client_id where o.id=p_order);
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_orders_to_confirm()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'غير مسموح';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'code',o.code,'status',o.status,'order_kind',o.order_kind,'billed_meters',o.billed_meters,'client_note',o.client_note,'created_at',o.created_at)||dtf_confirmation_info(o.id) order by o.created_at) from dtf_orders o where o.needs_confirmation and not nexus_group_private.is_draft(o.id) and o.status not in ('rejected','cancelled','delivered')),'[]'::jsonb);
end $function$
;
-- Only untouched online orders, not any order already in design or production.
update public.dtf_orders o set needs_confirmation=true
where o.order_source<>'counter' and o.status in ('new','ready_to_print') and not o.needs_confirmation
and o.confirmed_at is null and o.confirmed_by is null and o.print_started_at is null
and o.designer_id is null and o.printer_id is null
and not exists(select 1 from public.dtf_print_runs r where r.order_id=o.id)
and exists(select 1 from public.dtf_profiles p where p.id=o.client_id and p.trusted);
notify pgrst,'reload schema';

BEGIN;
CREATE OR REPLACE FUNCTION public.dtf_submit_order(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o dtf_orders;
begin
  select * into o from dtf_orders where id = p_order and client_id = auth.uid() for update;
  if nexus_group_private.is_draft(p_order) then raise exception 'أكد مجموعة الخدمات كاملة';end if;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if o.status <> 'new' then return; end if;
  if not exists (select 1 from dtf_order_images where order_id = p_order) then raise exception 'ارفع ملفاتك أولاً'; end if;
  -- The trust flag is server-controlled. Auto-confirm only after files are present.
  if o.needs_confirmation and exists(select 1 from public.dtf_profiles p where p.id=o.client_id and p.role='client' and p.active and p.trusted) then
    update public.dtf_orders set needs_confirmation=false,confirmed_by=null,confirmed_at=now(),confirm_note='Client Légendaire — confirmation automatique' where id=p_order;
    insert into public.dtf_order_events(order_id,actor_id,from_status,to_status,note) values(p_order,null,o.status,o.status,'⭐ تأكيد تلقائي للزبون الموثوق بعد رفع الملفات');
  end if;
  if o.order_kind = 'ready' then
    update dtf_orders set status = 'ready_to_print', final_length_cm = estimated_length_cm, printer_id = null where id = p_order;
  else
    perform dtf_notify_designers(p_order, 'طلبية جديدة للتصميم #' || o.code, o.billed_meters || ' م');
  end if;
end $function$
;
CREATE OR REPLACE FUNCTION nexus_design_private.order_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f nexus_design_private.files;
begin
 if new.status=old.status or (not nexus_design_private.required_order(old.id) and not (old.status='in_design' and (old.return_reason is not null or (old.order_kind='design' and old.order_type='print' and (old.order_source='app' or old.needs_design)))) and not exists(select 1 from nexus_design_private.files where order_id=old.id and state<>'abandoned')) then return new;end if;
 if old.status='in_design' and new.status='ready_to_print' then
  if not exists(select 1 from nexus_design_private.files a where a.order_id=old.id and a.kind='prepared' and a.state='published' and not exists(select 1 from nexus_design_private.files b where b.order_id=a.order_id and b.version=a.version and b.kind='return' and b.state='published')) then raise exception 'ارفع ملف التصميم النهائي وأرسله للطباعة أولاً';end if;
 elsif old.status='ready_to_print' and new.status='printing' then
  select * into f from nexus_design_private.files where order_id=old.id and kind='prepared' and state='published' order by version desc limit 1;
  if f.id is null or f.downloaded_at is null or (auth.uid() is distinct from f.download_actor and not public.dtf_is_staff_admin()) then raise exception 'نزّل آخر ملف جاهز للطباعة من برنامج Windows أولاً';end if;
 elsif old.status='ready_to_print' and new.status='new' then
  select * into f from nexus_design_private.files where order_id=old.id and kind='prepared' and state='published' order by version desc limit 1;
  if not exists(select 1 from nexus_design_private.files b where b.order_id=old.id and b.version=coalesce(f.version,1) and b.kind='return' and b.state='published' and (f.id is not null or b.legacy_return)) then raise exception 'ارفع الملف الأصلي المرفوض قبل إرجاع الطلبية';end if;
 end if;
 return new;
end$function$
;
CREATE OR REPLACE FUNCTION public.dtf_design_file_publish(p_id uuid, p_length numeric, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_length is null or p_length::text in ('NaN','Infinity','-Infinity') or p_length<=0 then raise exception 'أدخل الطول الحقيقي';end if;
  if (exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) or exists(select 1 from public.dtf_print_runs r where r.order_id=o.id and r.outcome='completed' and r.reported_m>0 and r.integrity_dismissed_at is null and r.integrity_superseded_by is null)) and p_length is distinct from coalesce(o.final_length_cm,o.estimated_length_cm) then raise exception 'لا تغير الطول الكامل في طلبية الاسترجاع؛ راجع الطول المتبقي';end if;
  update nexus_design_private.files set state='published',published_at=now() where id=f.id;
  if exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) or exists(select 1 from public.dtf_print_runs r where r.order_id=o.id and r.outcome='completed' and r.reported_m>0 and r.integrity_dismissed_at is null and r.integrity_superseded_by is null) then
   perform public.dtf_require_shift();
   update public.dtf_orders set printer_id=null,status='ready_to_print' where id=o.id and status='in_design';
   if not found then raise exception 'الطلبية لم تعد في مرحلة التصميم';end if;
  else perform public.dtf_design_done(o.id,p_length);end if;
 else
  if length(trim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'اكتب سبب التصحيح';end if;
  update nexus_design_private.files set state='published',published_at=now(),reason=trim(p_reason) where id=f.id;
  perform public.dtf_return_to_design(o.id,p_reason);
 end if;
end$function$
;
CREATE OR REPLACE FUNCTION public.dtf_work_orders_confirmation()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is null or dtf_my_role() is null or dtf_my_role()='client' then raise exception 'غير مسموح';end if;
 if dtf_my_role() not in ('admin','manager','designer','printer') then return coalesce((select jsonb_agg(to_jsonb(w)) from dtf_work_orders() w),'[]'::jsonb);end if;
 return coalesce((select jsonb_agg(to_jsonb(w)||dtf_confirmation_info(w.id)||jsonb_build_object('bins',nexus_bins_private.info(w.id),'production',nexus_quality_private.production_progress(w.id),'design_handoff',jsonb_build_object('required',nexus_design_private.required_order(w.id) or exists(select 1 from nexus_design_private.files f where f.order_id=w.id and f.state<>'abandoned'),'downloaded_by_me',exists(select 1 from nexus_design_private.files f where f.order_id=w.id and f.kind='prepared' and f.state='published' and f.downloaded_at is not null and f.download_actor=auth.uid() and not exists(select 1 from nexus_design_private.files z where z.order_id=f.order_id and z.kind='return' and z.version=f.version and z.state='published'))))) from dtf_work_orders() w),'[]'::jsonb);
end $function$
;
UPDATE nexus_design_private.config SET required_from=coalesce(required_from,now());
NOTIFY pgrst,'reload schema';
COMMIT;

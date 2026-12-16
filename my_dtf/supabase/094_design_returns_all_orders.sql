-- Accept verified rejection uploads for historical jobs, with explicit provenance.
alter table nexus_design_private.files add column legacy_return boolean not null default false;
CREATE OR REPLACE FUNCTION nexus_design_private.can_upload(p_order uuid, p_kind text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(nexus_design_private.can_order(p_order) and exists(select 1 from public.dtf_orders o where o.id=p_order and not o.needs_confirmation and
 (p_kind='prepared' and o.status='in_design' and (public.dtf_is_staff_admin() or (public.dtf_my_role()='designer' and o.designer_id=auth.uid())) and (o.order_kind='design' or o.return_reason is not null)
 or p_kind='return' and o.status='ready_to_print' and (public.dtf_is_staff_admin() or public.dtf_my_role()='printer'))),false)
$function$
;

CREATE OR REPLACE FUNCTION public.dtf_design_file_begin(p_id uuid, p_order uuid, p_kind text, p_name text, p_size bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.dtf_orders;f nexus_design_private.files;v integer;prev nexus_design_private.files;used bigint;legacy boolean:=false;last_return nexus_design_private.files;
begin
 if p_id is null or p_kind is null or p_kind not in ('prepared','return') or p_size is null or p_size not between 1 and 2147483648 or length(trim(coalesce(p_name,''))) not between 1 and 180 or not nexus_design_private.can_upload(p_order,p_kind) then raise exception 'غير مسموح أو ملف غير صالح' using errcode='42501';end if;
 if not exists(select 1 from nexus_design_private.config) then raise exception 'خدمة رفع التصميم غير مهيأة';end if;
 perform public.dtf_require_shift();
 perform pg_advisory_xact_lock(73009101);
 select * into o from public.dtf_orders where id=p_order for update;
 select * into f from nexus_design_private.files where id=p_id;
 if found then
  if (f.actor,f.order_id,f.kind,f.name,f.size_bytes) is distinct from (auth.uid(),p_order,p_kind,p_name,p_size) or f.state not in ('uploading','verified') then raise exception 'رقم العملية مستخدم';end if;
  return jsonb_build_object('id',f.id,'key',f.object_key,'state',f.state);
 end if;
 select * into prev from nexus_design_private.files where order_id=p_order and kind='prepared' and state='published' order by version desc limit 1;
 select * into last_return from nexus_design_private.files where order_id=p_order and kind='return' and state='published' order by version desc limit 1;
 if p_kind='prepared' then
  if last_return.id is not null and (last_return.downloaded_at is null or (last_return.download_actor is distinct from auth.uid() and not public.dtf_is_staff_admin())) then raise exception 'نزّل الملف المعاد أولاً';end if;
  if prev.id is not null and not exists(select 1 from nexus_design_private.files where order_id=p_order and version=prev.version and kind='return' and state='published' and downloaded_at is not null and (download_actor=auth.uid() or public.dtf_is_staff_admin())) then raise exception 'نزّل ملف التصحيح السابق أولاً';end if;
  v:=greatest(coalesce(prev.version,0),coalesce(last_return.version,0))+1;
 else
  legacy:=prev.id is null;
  if not legacy and (prev.downloaded_at is null or (prev.download_actor is distinct from auth.uid() and not public.dtf_is_staff_admin()) or prev.size_bytes<>p_size) then raise exception 'ارفع الملف الأصلي الذي تم تنزيله بنفس الحجم';end if;
  if legacy and last_return.id is not null then raise exception 'يجب رفع النسخة المصححة أولاً';end if;
  if exists(select 1 from public.dtf_print_runs where order_id=p_order and (needs_review or ended_at is null) and integrity_superseded_by is null and integrity_dismissed_at is null) then raise exception 'أكمل تقييم الطباعة قبل إرجاع الملف';end if;
  v:=coalesce(prev.version,1);
 end if;
 if not public.dtf_r2_can_accept(p_size) then raise exception 'مساحة الملفات ممتلئة';end if;
 insert into nexus_design_private.files(id,order_id,version,kind,actor,object_key,name,size_bytes,legacy_return)
 values(p_id,p_order,v,p_kind,auth.uid(),'workflow/'||auth.uid()||'/'||p_order||'/'||p_id,p_name,p_size,legacy) returning * into f;
 return jsonb_build_object('id',f.id,'key',f.object_key,'state',f.state);
end$function$
;

CREATE OR REPLACE FUNCTION public.dtf_return_to_design(p_order uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o dtf_orders; who text;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'اكتب سبب عدم صلاحية الملف'; end if;
  perform dtf_require_shift();
  if not dtf_can_see_order(p_order) then raise exception 'الطلبية غير متاحة لك'; end if;
  if not exists(select 1 from nexus_design_private.files f where f.order_id=p_order and f.kind='return' and f.state='published' and f.actor=auth.uid() and f.version=coalesce((select max(x.version) from nexus_design_private.files x where x.order_id=p_order and x.kind='prepared' and x.state='published'),1)) then raise exception 'ارفع الملف غير الصالح من برنامج Windows أو الموقع قبل إرساله للمصمم';end if;
  update dtf_orders set status = 'new', designer_id = null, printer_id = null, return_reason = left(trim(p_reason), 500)
   where id = p_order and status = 'ready_to_print'
  returning * into o;
  if o.id is null then raise exception 'يمكن إرجاع الطلبية قبل بدء الطباعة فقط'; end if;
  select split_part(full_name, ' ', 1) into who from dtf_profiles where id = auth.uid();
  update dtf_order_events set note = 'ملف غير صالح (' || coalesce(who, 'الطابع') || ') : ' || left(trim(p_reason), 300)
   where id = (select max(id) from dtf_order_events where order_id = p_order);
  perform dtf_notify_designers(p_order, 'ملف يحتاج تصحيح #' || o.code, left(trim(p_reason), 200));
end $function$
;

CREATE OR REPLACE FUNCTION public.dtf_design_workflow(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not nexus_design_private.can_order(p_order) then raise exception 'غير مسموح' using errcode='42501';end if;
 return jsonb_build_object('active',exists(select 1 from nexus_design_private.files where order_id=p_order and state<>'abandoned'),
 'files',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'version',f.version,'kind',f.kind,'name',f.name,'size',f.size_bytes,'state',f.state,'reason',f.reason,'own',f.actor=auth.uid(),'downloaded',f.downloaded_at is not null,'host',f.download_host,'canDownload',nexus_design_private.can_download(f.id),'legacyReturn',f.legacy_return,'downloadedByMe',f.download_actor=auth.uid()) order by version desc,kind desc) from nexus_design_private.files f where order_id=p_order and state<>'abandoned' and (state='published' or actor=auth.uid() or public.dtf_is_staff_admin())),'[]'::jsonb));
end$function$
;

CREATE OR REPLACE FUNCTION nexus_design_private.order_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f nexus_design_private.files;
begin
 if new.status=old.status or (not nexus_design_private.required_order(old.id) and not (old.status='in_design' and old.return_reason is not null) and not exists(select 1 from nexus_design_private.files where order_id=old.id and state<>'abandoned')) then return new;end if;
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

CREATE OR REPLACE FUNCTION public.dtf_design_download_claim(p_id uuid, p_ticket uuid, p_host text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f nexus_design_private.files;c bigint;n text;stable_name text;
begin
 if p_ticket is null or length(trim(coalesce(p_host,''))) not between 1 and 80 or not nexus_design_private.can_download(p_id) then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into f from nexus_design_private.files where id=p_id for update;
 if f.downloaded_at is not null then
  if f.download_actor=auth.uid() and f.download_host=p_host then return jsonb_build_object('state','owned','path',f.pc_path,'size',f.size_bytes,'key',f.object_key);end if;
  return jsonb_build_object('state','busy','host',f.download_host);
 end if;
 if f.lease_until>now() and (f.download_ticket,f.download_actor,f.download_host) is distinct from (p_ticket,auth.uid(),p_host) then return jsonb_build_object('state','busy','host',f.download_host);end if;
 update nexus_design_private.files set download_ticket=p_ticket,download_actor=auth.uid(),download_host=p_host,lease_until=now()+interval '10 minutes' where id=f.id;
 select o.code,p.full_name into c,n from public.dtf_orders o join public.dtf_profiles p on p.id=o.client_id where o.id=f.order_id;
 select name into stable_name from nexus_design_private.files where order_id=f.order_id and kind='prepared' and version=1 and state='published';
 return jsonb_build_object('state','claimed','key',f.object_key,'size',f.size_bytes,'code',c,'client',n,'name',case when f.kind='prepared' then f.name else 'CORRECTION V'||f.version||' '||f.name end);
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
  if p_length is null or p_length<=0 then raise exception 'أدخل الطول الحقيقي';end if;
  if exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) and p_length is distinct from coalesce(o.final_length_cm,o.estimated_length_cm) then raise exception 'لا تغير الطول الكامل في طلبية الاسترجاع؛ راجع الطول المتبقي';end if;
  update nexus_design_private.files set state='published',published_at=now() where id=f.id;
  if exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) then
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

CREATE OR REPLACE FUNCTION public.dtf_design_upload_verify(p_key text, p_size bigint, p_etag text, p_proof text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f nexus_design_private.files;
begin
 if p_proof is null or not exists(select 1 from nexus_design_private.config c where c.proof_hash=encode(extensions.digest(p_proof,'sha256'),'hex')) then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into f from nexus_design_private.files where object_key=p_key for update;
 if not found or f.actor<>auth.uid() or f.size_bytes<>p_size or f.state not in ('uploading','verified') or not nexus_design_private.can_upload(f.order_id,f.kind) then raise exception 'تعذر تأكيد رفع الملف';end if;
 if length(trim(coalesce(p_etag,''))) not between 1 and 200 then raise exception 'بصمة الملف غير متاحة';end if;
 if f.kind='return' and not f.legacy_return and not exists(select 1 from nexus_design_private.files x where x.order_id=f.order_id and x.version=f.version and x.kind='prepared' and x.object_etag=p_etag) then raise exception 'الملف المرفوع لا يطابق الملف الأصلي';end if;
 if f.object_etag is not null and f.object_etag<>p_etag then raise exception 'تغيّر الملف';end if;
 update nexus_design_private.files set state='verified',object_etag=p_etag,verified_at=coalesce(verified_at,now()) where id=f.id;
 return jsonb_build_object('id',f.id,'version',f.version,'size',f.size_bytes);
end$function$
;
notify pgrst,'reload schema';

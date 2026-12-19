-- Plusieurs fichiers séparés par version de design (total ≤ 2 Go par version).
-- Un fichier « return » (rejet de l'imprimeur) reste unique par version.

drop index if exists nexus_design_private.design_version_kind_active;
create unique index if not exists design_return_version_active on nexus_design_private.files(order_id,version) where kind='return' and state<>'abandoned';

-- Version prête : dernière version « prepared » publiée sans rejet publié à cette version.
create or replace function nexus_design_private.ready_version(p_order uuid) returns integer language sql stable security definer set search_path='' as $$
 select v from (select max(version) v from nexus_design_private.files where order_id=p_order and kind='prepared' and state='published') m
 where v is not null and not exists(select 1 from nexus_design_private.files z where z.order_id=p_order and z.kind='return' and z.version=m.v and z.state='published')
$$;
-- Tous les fichiers de la version prête sont téléchargés par moi (ou c'est moi qui les ai préparés).
create or replace function nexus_design_private.all_downloaded_by_me(p_order uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(nexus_design_private.ready_version(p_order) is not null and not exists(
  select 1 from nexus_design_private.files f where f.order_id=p_order and f.kind='prepared' and f.state='published' and f.version=nexus_design_private.ready_version(p_order)
  and not ((f.downloaded_at is not null and f.download_actor=auth.uid()) or f.actor=auth.uid())),false)
$$;
revoke all on function nexus_design_private.ready_version(uuid),nexus_design_private.all_downloaded_by_me(uuid) from public,anon,authenticated;

create or replace function public.dtf_design_file_begin(p_id uuid, p_order uuid, p_kind text, p_name text, p_size bigint)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare o public.dtf_orders;f nexus_design_private.files;v integer;prev nexus_design_private.files;legacy boolean:=false;last_return nexus_design_private.files;batch_size bigint;batch_count integer;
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
  select coalesce(sum(size_bytes),0),count(*) into batch_size,batch_count from nexus_design_private.files where order_id=p_order and kind='prepared' and version=v and actor=auth.uid() and state in ('uploading','verified');
  if batch_count>=100 then raise exception 'عدد الملفات كبير جداً (100 ملف كحد أقصى)';end if;
  if batch_size+p_size>2147483648 then raise exception 'مجموع الملفات يتجاوز 2 جيغا';end if;
 else
  legacy:=prev.id is null;
  if not legacy and not exists(select 1 from nexus_design_private.files x where x.order_id=p_order and x.kind='prepared' and x.state='published' and x.version=prev.version and x.size_bytes=p_size and x.downloaded_at is not null and (x.download_actor=auth.uid() or public.dtf_is_staff_admin())) then raise exception 'ارفع الملف الأصلي الذي تم تنزيله بنفس الحجم';end if;
  if legacy and last_return.id is not null then raise exception 'يجب رفع النسخة المصححة أولاً';end if;
  if exists(select 1 from public.dtf_print_runs where order_id=p_order and (needs_review or ended_at is null) and integrity_superseded_by is null and integrity_dismissed_at is null) then raise exception 'أكمل تقييم الطباعة قبل إرجاع الملف';end if;
  v:=coalesce(prev.version,1);
 end if;
 if not public.dtf_r2_can_accept(p_size) then raise exception 'مساحة الملفات ممتلئة';end if;
 insert into nexus_design_private.files(id,order_id,version,kind,actor,object_key,name,size_bytes,legacy_return)
 values(p_id,p_order,v,p_kind,auth.uid(),'workflow/'||auth.uid()||'/'||p_order||'/'||p_id,p_name,p_size,legacy) returning * into f;
 return jsonb_build_object('id',f.id,'key',f.object_key,'state',f.state);
end$function$;

-- Publier un fichier « prepared » publie toute la série de mes fichiers vérifiés de cette version.
create or replace function public.dtf_design_file_publish(p_id uuid, p_length numeric, p_reason text)
 returns void language plpgsql security definer set search_path to '' as $function$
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
  if exists(select 1 from nexus_design_private.files where order_id=f.order_id and kind='prepared' and version=f.version and actor=auth.uid() and state='uploading') then raise exception 'أكمل رفع كل الملفات أو ألغِ الملف غير المكتمل';end if;
  if (exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) or exists(select 1 from public.dtf_print_runs r where r.order_id=o.id and r.outcome='completed' and r.reported_m>0 and r.integrity_dismissed_at is null and r.integrity_superseded_by is null)) and p_length is distinct from coalesce(o.final_length_cm,o.estimated_length_cm) then raise exception 'لا تغير الطول الكامل في طلبية الاسترجاع؛ راجع الطول المتبقي';end if;
  update nexus_design_private.files set state='published',published_at=now() where order_id=f.order_id and kind='prepared' and version=f.version and actor=auth.uid() and state='verified';
  if exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) or exists(select 1 from public.dtf_print_runs r where r.order_id=o.id and r.outcome='completed' and r.reported_m>0 and r.integrity_dismissed_at is null and r.integrity_superseded_by is null) then
   perform public.dtf_require_shift();
   update public.dtf_orders set printer_id=case when designer_id=printer_id then printer_id end,status='ready_to_print' where id=o.id and status='in_design';
   if not found then raise exception 'الطلبية لم تعد في مرحلة التصميم';end if;
  else perform public.dtf_design_done(o.id,p_length);end if;
 else
  if length(trim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'اكتب سبب التصحيح';end if;
  update nexus_design_private.files set state='published',published_at=now(),reason=trim(p_reason) where id=f.id;
  perform public.dtf_return_to_design(o.id,p_reason);
 end if;
end$function$;

-- Impression : tous les fichiers de la dernière version doivent être téléchargés.
create or replace function nexus_design_private.order_guard()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare f nexus_design_private.files;v integer;
begin
 if new.status=old.status or (not nexus_design_private.required_order(old.id) and not (old.status='in_design' and (old.return_reason is not null or (old.order_kind='design' and old.order_type='print' and (old.order_source='app' or old.needs_design)))) and not exists(select 1 from nexus_design_private.files where order_id=old.id and state<>'abandoned')) then return new;end if;
 if old.status='in_design' and new.status='ready_to_print' then
  if not exists(select 1 from nexus_design_private.files a where a.order_id=old.id and a.kind='prepared' and a.state='published' and not exists(select 1 from nexus_design_private.files b where b.order_id=a.order_id and b.version=a.version and b.kind='return' and b.state='published')) then raise exception 'ارفع ملف التصميم النهائي وأرسله للطباعة أولاً';end if;
 elsif old.status='ready_to_print' and new.status='printing' then
  select max(version) into v from nexus_design_private.files where order_id=old.id and kind='prepared' and state='published';
  if v is null or exists(select 1 from nexus_design_private.files x where x.order_id=old.id and x.kind='prepared' and x.state='published' and x.version=v and x.actor is distinct from auth.uid() and (x.downloaded_at is null or (auth.uid() is distinct from x.download_actor and not public.dtf_is_staff_admin() and coalesce(auth.role(),'')<>'service_role'))) then raise exception 'نزّل كل ملفات الطباعة الأخيرة من برنامج Windows أولاً';end if;
 elsif old.status='ready_to_print' and new.status='new' then
  select * into f from nexus_design_private.files where order_id=old.id and kind='prepared' and state='published' order by version desc limit 1;
  if not exists(select 1 from nexus_design_private.files b where b.order_id=old.id and b.version=coalesce(f.version,1) and b.kind='return' and b.state='published' and (f.id is not null or b.legacy_return)) then raise exception 'ارفع الملف الأصلي المرفوض قبل إرجاع الطلبية';end if;
 end if;
 return new;
end$function$;

-- Poste imprimeur : « téléchargé par moi » = tous les fichiers de la version prête.
do $$
declare d text;old_expr text:='exists(select 1 from nexus_design_private.files f where f.order_id=w.id and f.kind=''prepared'' and f.state=''published'' and ((f.downloaded_at is not null and f.download_actor=auth.uid()) or f.actor=auth.uid()) and not exists(select 1 from nexus_design_private.files z where z.order_id=f.order_id and z.kind=''return'' and z.version=f.version and z.state=''published''))';
begin
 select pg_get_functiondef('public.dtf_work_orders_confirmation()'::regprocedure) into d;
 if position(old_expr in d)=0 then raise exception 'dtf_work_orders_confirmation: expression introuvable';end if;
 execute replace(d,old_expr,'nexus_design_private.all_downloaded_by_me(w.id)');
end$$;

notify pgrst,'reload schema';

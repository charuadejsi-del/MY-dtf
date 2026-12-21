-- Internal production files: original client files remain in their original tables.
create schema nexus_design_private;
revoke all on schema nexus_design_private from public,anon,authenticated;
create table nexus_design_private.config(id boolean primary key default true check(id),proof_hash text not null);
create table nexus_design_private.files(
 id uuid primary key,order_id uuid not null references public.dtf_orders(id),version integer not null check(version>0),
 kind text not null check(kind in ('prepared','return')),actor uuid not null,
 object_key text unique not null,name text not null,size_bytes bigint not null check(size_bytes between 1 and 2147483648),
 state text not null default 'uploading' check(state in ('uploading','verified','published','abandoned')),
 reason text,object_etag text,created_at timestamptz not null default now(),verified_at timestamptz,published_at timestamptz,
 download_ticket uuid,download_actor uuid,download_host text,lease_until timestamptz,
 pc_path text,downloaded_at timestamptz,deleted_at timestamptz
);
create unique index design_version_kind_active on nexus_design_private.files(order_id,version,kind) where state<>'abandoned';
create index design_order_files on nexus_design_private.files(order_id,version desc);
alter table nexus_design_private.config enable row level security;
alter table nexus_design_private.files enable row level security;
revoke all on nexus_design_private.config,nexus_design_private.files from public,anon,authenticated;
create function nexus_design_private.can_order(p_order uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and public.dtf_can_see_order(p_order),false)
$$;
create function nexus_design_private.can_upload(p_order uuid,p_kind text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(nexus_design_private.can_order(p_order) and exists(select 1 from public.dtf_orders o where o.id=p_order and not o.needs_confirmation and
 (p_kind='prepared' and o.status='in_design' and (public.dtf_is_staff_admin() or (public.dtf_my_role()='designer' and o.designer_id=auth.uid())) and o.order_kind='design'
 or p_kind='return' and o.status='ready_to_print' and (public.dtf_is_staff_admin() or public.dtf_my_role()='printer'))),false)
$$;
create function public.dtf_design_file_begin(p_id uuid,p_order uuid,p_kind text,p_name text,p_size bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.dtf_orders;f nexus_design_private.files;v integer;prev nexus_design_private.files;used bigint;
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
 if p_kind='prepared' then
  if prev.id is not null and not exists(select 1 from nexus_design_private.files where order_id=p_order and version=prev.version and kind='return' and state='published' and downloaded_at is not null and (download_actor=auth.uid() or public.dtf_is_staff_admin())) then raise exception 'نزّل ملف التصحيح السابق أولاً';end if;
  v:=coalesce(prev.version,0)+1;
 else
  if prev.id is null or prev.downloaded_at is null or (prev.download_actor<>auth.uid() and not public.dtf_is_staff_admin()) or prev.size_bytes<>p_size then raise exception 'ارفع الملف الأصلي الذي تم تنزيله بنفس الحجم';end if;
  if exists(select 1 from public.dtf_print_runs where order_id=p_order and (needs_review or ended_at is null) and integrity_superseded_by is null and integrity_dismissed_at is null) then raise exception 'أكمل تقييم الطباعة قبل إرجاع الملف';end if;
  v:=prev.version;
 end if;
 if not public.dtf_r2_can_accept(p_size) then raise exception 'مساحة الملفات ممتلئة';end if;
 insert into nexus_design_private.files(id,order_id,version,kind,actor,object_key,name,size_bytes)
 values(p_id,p_order,v,p_kind,auth.uid(),'workflow/'||auth.uid()||'/'||p_order||'/'||p_id,p_name,p_size) returning * into f;
 return jsonb_build_object('id',f.id,'key',f.object_key,'state',f.state);
end$$;
create function public.dtf_design_upload_allowed(p_key text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(exists(select 1 from nexus_design_private.files f where f.object_key=p_key and f.actor=auth.uid() and f.state='uploading' and nexus_design_private.can_upload(f.order_id,f.kind)),false)
$$;
create function public.dtf_design_upload_verify(p_key text,p_size bigint,p_etag text,p_proof text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare f nexus_design_private.files;
begin
 if p_proof is null or not exists(select 1 from nexus_design_private.config c where c.proof_hash=encode(extensions.digest(p_proof,'sha256'),'hex')) then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into f from nexus_design_private.files where object_key=p_key for update;
 if not found or f.actor<>auth.uid() or f.size_bytes<>p_size or f.state not in ('uploading','verified') or not nexus_design_private.can_upload(f.order_id,f.kind) then raise exception 'تعذر تأكيد رفع الملف';end if;
 if length(trim(coalesce(p_etag,''))) not between 1 and 200 then raise exception 'بصمة الملف غير متاحة';end if;
 if f.kind='return' and not exists(select 1 from nexus_design_private.files x where x.order_id=f.order_id and x.version=f.version and x.kind='prepared' and x.object_etag=p_etag) then raise exception 'الملف المرفوع لا يطابق الملف الأصلي';end if;
 if f.object_etag is not null and f.object_etag<>p_etag then raise exception 'تغيّر الملف';end if;
 update nexus_design_private.files set state='verified',object_etag=p_etag,verified_at=coalesce(verified_at,now()) where id=f.id;
 return jsonb_build_object('id',f.id,'version',f.version,'size',f.size_bytes);
end$$;
create function public.dtf_design_upload_abandon(p_key text,p_proof text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_proof is null or not exists(select 1 from nexus_design_private.config c where c.proof_hash=encode(extensions.digest(p_proof,'sha256'),'hex')) then raise exception 'غير مسموح' using errcode='42501';end if;
 update nexus_design_private.files set state='abandoned' where object_key=p_key and actor=auth.uid() and state in ('uploading','verified','abandoned');
 if not found then raise exception 'لا يمكن إلغاء الملف';end if;
end$$;
create function public.dtf_design_abandoned_deleted(p_key text,p_proof text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_proof is null or not exists(select 1 from nexus_design_private.config c where c.proof_hash=encode(extensions.digest(p_proof,'sha256'),'hex')) then raise exception 'غير مسموح' using errcode='42501';end if;
 update nexus_design_private.files set deleted_at=coalesce(deleted_at,now()) where object_key=p_key and actor=auth.uid() and state='abandoned';
 if not found then raise exception 'غير مسموح';end if;
end$$;
create function public.dtf_design_file_publish(p_id uuid,p_length numeric,p_reason text) returns void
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
  perform public.dtf_design_done(o.id,p_length);
 else
  if length(trim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'اكتب سبب التصحيح';end if;
  update nexus_design_private.files set state='published',published_at=now(),reason=trim(p_reason) where id=f.id;
  perform public.dtf_return_to_design(o.id,p_reason);
 end if;
end$$;
-- Guard older clients too, only on orders explicitly using the new workflow.
create function nexus_design_private.order_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare f nexus_design_private.files;
begin
 if new.status=old.status or not exists(select 1 from nexus_design_private.files where order_id=old.id and state<>'abandoned') then return new;end if;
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
create trigger nexus_design_order_guard before update of status on public.dtf_orders for each row execute function nexus_design_private.order_guard();
create function nexus_design_private.can_download(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(exists(select 1 from nexus_design_private.files f join public.dtf_orders o on o.id=f.order_id where f.id=p_id and f.state='published' and nexus_design_private.can_order(o.id) and
 (f.kind='prepared' and o.status in ('ready_to_print','printing') and (public.dtf_is_staff_admin() or public.dtf_my_role()='printer') and not exists(select 1 from nexus_design_private.files x where x.order_id=f.order_id and x.version=f.version and x.kind='return' and x.state='published')
 or f.kind='return' and o.status='in_design' and (public.dtf_is_staff_admin() or (public.dtf_my_role()='designer' and o.designer_id=auth.uid())))),false)
$$;
create function public.dtf_design_download_claim(p_id uuid,p_ticket uuid,p_host text) returns jsonb
language plpgsql security definer set search_path='' as $$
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
 return jsonb_build_object('state','claimed','key',f.object_key,'size',f.size_bytes,'code',c,'client',n,'name',case when f.kind='prepared' then coalesce(stable_name,f.name) else 'CORRECTION V'||f.version||' '||f.name end);
end$$;
create function public.dtf_design_download_allowed(p_key text,p_ticket uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(exists(select 1 from nexus_design_private.files f where f.object_key=p_key and f.download_ticket=p_ticket and f.download_actor=auth.uid() and f.lease_until>now() and f.downloaded_at is null and f.deleted_at is null and nexus_design_private.can_download(f.id)),false)
$$;
create function public.dtf_design_download_renew(p_id uuid,p_ticket uuid) returns void language plpgsql security definer set search_path='' as $$
begin update nexus_design_private.files set lease_until=now()+interval '10 minutes' where id=p_id and download_ticket=p_ticket and download_actor=auth.uid() and downloaded_at is null and nexus_design_private.can_download(id);if not found then raise exception 'انتهى الحجز';end if;end$$;
create function public.dtf_design_download_release(p_id uuid,p_ticket uuid) returns void language plpgsql security definer set search_path='' as $$
begin update nexus_design_private.files set download_ticket=null,download_actor=null,download_host=null,lease_until=null where id=p_id and download_ticket=p_ticket and download_actor=auth.uid() and downloaded_at is null;end$$;
create function public.dtf_design_download_finish(p_id uuid,p_ticket uuid,p_path text,p_size bigint) returns void language plpgsql security definer set search_path='' as $$
declare f nexus_design_private.files;
begin
 if auth.uid() is null or length(trim(coalesce(p_path,''))) not between 1 and 400 then raise exception 'غير مسموح';end if;
 select * into f from nexus_design_private.files where id=p_id for update;
 if not found or f.download_ticket is distinct from p_ticket or f.download_actor is distinct from auth.uid() or f.size_bytes is distinct from p_size then raise exception 'تعذر تأكيد الملف';end if;
 if f.downloaded_at is not null then if f.pc_path=p_path then return;end if;raise exception 'تم التحميل مسبقاً';end if;
 if not nexus_design_private.can_download(p_id) then raise exception 'غير مسموح';end if;
 update nexus_design_private.files set downloaded_at=now(),pc_path=p_path where id=p_id;
end$$;
create function public.dtf_design_delete_allowed(p_key text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(exists(select 1 from nexus_design_private.files f where f.object_key=p_key and f.download_actor=auth.uid() and f.downloaded_at is not null and f.pc_path is not null),false)
$$;
create function public.dtf_design_deleted(p_key text,p_proof text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_proof is null or not exists(select 1 from nexus_design_private.config c where c.proof_hash=encode(extensions.digest(p_proof,'sha256'),'hex')) or not public.dtf_design_delete_allowed(p_key) then raise exception 'غير مسموح' using errcode='42501';end if;
 update nexus_design_private.files set deleted_at=coalesce(deleted_at,now()) where object_key=p_key;
end$$;
create function public.dtf_design_workflow(p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not nexus_design_private.can_order(p_order) then raise exception 'غير مسموح' using errcode='42501';end if;
 return jsonb_build_object('active',exists(select 1 from nexus_design_private.files where order_id=p_order and state<>'abandoned'),
 'files',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'version',f.version,'kind',f.kind,'name',f.name,'size',f.size_bytes,'state',f.state,'reason',f.reason,'own',f.actor=auth.uid(),'downloaded',f.downloaded_at is not null,'host',f.download_host,'canDownload',nexus_design_private.can_download(f.id)) order by version desc,kind desc) from nexus_design_private.files f where order_id=p_order and state<>'abandoned' and (state='published' or actor=auth.uid() or public.dtf_is_staff_admin())),'[]'::jsonb));
end$$;
-- Limit old original downloads by printers once a prepared file is published.
create function nexus_design_private.original_claim_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if public.dtf_my_role()='printer' and new.relay_claimed_at is distinct from old.relay_claimed_at and exists(select 1 from nexus_design_private.files f where f.order_id=new.order_id and f.kind='prepared' and f.state='published') then raise exception 'نزّل الملف النهائي من قسم التصميم';end if;return new;
end$$;
create trigger nexus_design_original_claim before update of relay_claimed_at on public.dtf_order_images for each row execute function nexus_design_private.original_claim_guard();
revoke all on all functions in schema nexus_design_private from public,anon,authenticated;
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('dtf_design_file_begin','dtf_design_upload_allowed','dtf_design_upload_verify','dtf_design_upload_abandon','dtf_design_abandoned_deleted','dtf_design_file_publish','dtf_design_download_claim','dtf_design_download_allowed','dtf_design_download_renew','dtf_design_download_release','dtf_design_download_finish','dtf_design_delete_allowed','dtf_design_deleted','dtf_design_workflow') loop execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to authenticated',f.signature);end loop;end$$;
create or replace function public.dtf_r2_can_accept(p_size bigint) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(p_size>0 and coalesce((select sum(coalesce(file_size,0)) from public.dtf_order_images where storage='r2' and r2_deleted_at is null),0)
 +coalesce((select sum(f.file_size) from public.dtf_manual_files f join public.dtf_manual_drafts d on d.id=f.draft_id where d.committed_at is null),0)
 +coalesce((select sum(size_bytes) from nexus_design_private.files where deleted_at is null),0)+p_size<=9::bigint*1024*1024*1024,false)
$$;
create or replace function public.dtf_download_allowed(p_key text,p_ticket uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and p_ticket is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and exists(
 select 1 from public.dtf_order_images i join nexus_relay_private.manual_leases l on l.image_id=i.id
 where i.storage='r2' and i.storage_path=p_key and i.relay_state='pending' and i.r2_deleted_at is null and l.ticket=p_ticket and l.actor=auth.uid() and l.expires_at>now() and public.dtf_can_see_order(i.order_id)
 and not(public.dtf_my_role()='printer' and exists(select 1 from nexus_design_private.files f where f.order_id=i.order_id and f.kind='prepared' and f.state='published'))),false)
$$;
notify pgrst,'reload schema';

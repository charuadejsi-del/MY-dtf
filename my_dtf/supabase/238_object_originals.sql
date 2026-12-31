-- Fichiers originaux du client (PDF, AI, PSD, PNG, TIF, JPG) joints à une commande d'objet, gardés dans R2.
-- Le Worker n'est pas modifié : il passe par les mêmes contrôles « manual », élargis ici au brouillon du client.
create table if not exists public.dtf_object_uploads(
 id uuid primary key, client_id uuid not null references public.dtf_profiles(id), created_at timestamptz not null default now(), submitted_at timestamptz);
create table if not exists public.dtf_object_files(
 key text primary key, request_id uuid not null references public.dtf_object_uploads(id), client_id uuid not null,
 file_name text not null, file_size bigint not null check(file_size>0), studio boolean not null default false,
 created_at timestamptz not null default now(), removed_at timestamptz, r2_deleted_at timestamptz);
create index if not exists dtf_object_files_request on public.dtf_object_files(request_id);
alter table public.dtf_object_uploads enable row level security; alter table public.dtf_object_files enable row level security;
revoke all on public.dtf_object_uploads,public.dtf_object_files from anon,authenticated;

create or replace function public.dtf_object_begin(p_id uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid:=auth.uid(); d public.dtf_object_uploads;
begin
 if u is null or public.dtf_my_role()::text is distinct from 'client' or p_id is null then raise exception 'خاص بالزبائن' using errcode='42501';end if;
 select * into d from public.dtf_object_uploads where id=p_id;
 if found then
  if d.client_id<>u then raise exception 'رقم الطلب مستخدم';end if;
 else
  if (select count(*) from public.dtf_object_uploads where client_id=u and submitted_at is null and created_at>now()-interval '1 day')>=20 then raise exception 'محاولات كثيرة، أعد المحاولة لاحقاً';end if;
  insert into public.dtf_object_uploads(id,client_id) values(p_id,u) on conflict(id) do nothing;
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('key',f.key,'name',f.file_name,'size',f.file_size) order by f.created_at) from public.dtf_object_files f where f.request_id=p_id and f.client_id=u and f.removed_at is null),'[]'::jsonb);
end$$;

create or replace function public.dtf_object_file_drop(p_key text) returns void
language plpgsql security definer set search_path to '' as $$
begin
 update public.dtf_object_files f set removed_at=now() where f.key=p_key and f.client_id=auth.uid() and f.removed_at is null and exists(select 1 from public.dtf_object_uploads d where d.id=f.request_id and d.submitted_at is null);
end$$;

create or replace function public.dtf_object_can_upload(p_id uuid,p_actor uuid) returns boolean
language sql stable security definer set search_path to '' as $$
 select coalesce(exists(select 1 from public.dtf_object_uploads d join public.dtf_profiles p on p.id=d.client_id where d.id=p_id and d.client_id=p_actor and p.active and p.role::text='client' and d.submitted_at is null and d.created_at>now()-interval '7 days')
  and (select count(*) from public.dtf_object_files f where f.request_id=p_id and f.removed_at is null)<10,false)$$;

create or replace function public.dtf_manual_can_upload(p_draft uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
 select (coalesce(dtf_is_counter(),false) and exists(select 1 from dtf_manual_drafts where id=p_draft and created_by=auth.uid() and committed_at is null and created_at>now()-interval '1 day')) or dtf_object_can_upload(p_draft,auth.uid())$$;

create or replace function public.dtf_manual_register_file(p_actor uuid,p_draft uuid,p_key text,p_name text,p_size bigint) returns void
language plpgsql security definer set search_path to 'public' as $$
declare d dtf_manual_drafts;
begin
 if exists(select 1 from dtf_object_uploads where id=p_draft) then
  if not dtf_object_can_upload(p_draft,p_actor) or p_key not like p_actor::text||'/'||p_draft::text||'/%' or p_size is null or p_size<1 then raise exception 'ملف غير صالح'; end if;
  insert into dtf_object_files(key,request_id,client_id,file_name,file_size) values(p_key,p_draft,p_actor,left(coalesce(nullif(p_name,''),'file'),200),p_size) on conflict(key) do nothing; return;
 end if;
 select * into d from dtf_manual_drafts where id=p_draft for update;
 if d.id is null or d.created_by<>p_actor or d.committed_at is not null or d.created_at<now()-interval '1 day' or p_key not like p_actor::text||'/'||p_draft::text||'/%' then raise exception 'ملف غير صالح'; end if;
 if not exists(select 1 from dtf_profiles where id=p_actor and active and role::text in ('admin','manager','counter')) then raise exception 'غير مسموح'; end if;
 insert into dtf_manual_files(key,draft_id,file_name,file_size) values(p_key,p_draft,left(p_name,200),p_size) on conflict(key) do nothing;
end$$;

-- Envoi de la demande avec ses originaux : obligatoire dès qu'un logo ou une image est utilisé.
create or replace function public.dtf_object_request_v2(p_id uuid,p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid:=auth.uid(); r jsonb; keys text[]; n integer;
begin
 if u is null or public.dtf_my_role()::text is distinct from 'client' then raise exception 'خاص بالزبائن' using errcode='42501';end if;
 if jsonb_typeof(p->'originals') is distinct from 'array' or jsonb_array_length(p->'originals')>10 then raise exception 'ملفات الزبون غير صحيحة';end if;
 perform 1 from public.dtf_object_uploads where id=p_id and client_id=u for update;
 if not found then raise exception 'ارفع ملفك من جديد';end if;
 select coalesce(array_agg(x->>'key'),'{}') into keys from jsonb_array_elements(p->'originals') x;
 select count(*) into n from public.dtf_object_files where key=any(keys) and request_id=p_id and client_id=u and removed_at is null;
 if n<>cardinality(keys) then raise exception 'ملف لم يكتمل رفعه، أعد المحاولة';end if;
 if coalesce((p->>'need_file')::boolean,false) and n=0 then raise exception 'ارفع ملفك الأصلي أولاً';end if;
 r:=public.dtf_object_request(p_id,p);
 update public.dtf_object_uploads set submitted_at=now() where id=p_id and submitted_at is null;
 if found then
  update public.dtf_object_files f set studio=coalesce((select (x->>'studio')::boolean from jsonb_array_elements(p->'originals') x where x->>'key'=f.key),false) where f.key=any(keys);
  update public.dtf_object_files set removed_at=now() where request_id=p_id and removed_at is null and not key=any(keys);
 end if;
 return r;
end$$;

create or replace function public.dtf_object_originals(p_id uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('key',f.key,'name',f.file_name,'size',f.file_size,'studio',f.studio,'gone',f.r2_deleted_at is not null) order by f.studio desc,f.created_at),'[]'::jsonb) from public.dtf_object_files f where f.request_id=p_id and f.removed_at is null$$;

-- Mêmes fichiers dans la fiche de la commande, pour le designer et l'imprimeur qui y ont accès.
create or replace function public.dtf_object_order_files(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare q public.dtf_object_requests;
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in('admin','manager','designer','printer'),false) or not public.dtf_can_see_order(p_order) then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into q from public.dtf_object_requests where order_id=p_order; if not found then return null;end if;
 return jsonb_build_object('code',q.code,'originals',public.dtf_object_originals(q.id),'files',q.files);
end$$;

create or replace function public.dtf_preview_allowed(p_key text) returns boolean
language sql stable security definer set search_path to '' as $$
 select coalesce(auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','printer','designer') and (exists(
  select 1 from public.dtf_order_images i where i.storage='r2' and i.storage_path=p_key and i.r2_deleted_at is null
   and coalesce(i.file_name,i.storage_path) ~* '\.(pdf|ai|tiff?|png|jpe?g|webp)$' and public.dtf_can_see_order(i.order_id))
  or exists(select 1 from public.dtf_object_files f join public.dtf_object_requests q on q.id=f.request_id where f.key=p_key and f.removed_at is null and f.r2_deleted_at is null
   and (public.dtf_is_staff_admin() or (q.order_id is not null and public.dtf_can_see_order(q.order_id))))),false)$$;

-- Place dans R2 : comptée, et libérée quand le fichier ne sert plus.
create or replace function public.dtf_r2_can_accept(p_size bigint) returns boolean
language sql stable security definer set search_path to '' as $$
 select coalesce(p_size>0 and coalesce((select sum(coalesce(file_size,0)) from public.dtf_order_images where storage='r2' and r2_deleted_at is null),0)
 +coalesce((select sum(f.file_size) from public.dtf_manual_files f join public.dtf_manual_drafts d on d.id=f.draft_id where d.committed_at is null),0)
 +coalesce((select sum(size_bytes) from nexus_design_private.files where deleted_at is null),0)
 +coalesce((select sum(file_size) from public.dtf_object_files where r2_deleted_at is null),0)+p_size<=9::bigint*1024*1024*1024,false)$$;

create or replace function public.dtf_object_file_useless(p_key text) returns boolean
language sql stable security definer set search_path to '' as $$
 select coalesce((select f.removed_at is not null or (d.submitted_at is null and d.created_at<now()-interval '7 days') or q.state='rejected' or o.status::text in('cancelled','rejected') or (o.status::text='delivered' and o.updated_at<now()-interval '30 days')
  from public.dtf_object_files f join public.dtf_object_uploads d on d.id=f.request_id left join public.dtf_object_requests q on q.id=f.request_id left join public.dtf_orders o on o.id=q.order_id where f.key=p_key and f.r2_deleted_at is null),false)$$;

create or replace function public.dtf_r2_can_delete(p_key text) returns boolean
language sql stable security definer set search_path to '' as $$
 select coalesce(auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and (
  exists(
   select 1 from public.dtf_order_images i join nexus_relay_private.verified_files v on v.image_id=i.id and v.pc_path=i.pc_path and v.pc_host=i.pc_host and v.size_bytes=i.file_size
   where i.storage_path=p_key and i.storage='r2' and i.relay_state='done' and i.pc_deleted_at is null and public.dtf_can_see_order(i.order_id)
   and not exists(select 1 from public.dtf_orders o where o.id=i.order_id and o.order_source='counter' and o.needs_design and o.status in ('new','in_design')))
  or exists(
   select 1 from public.dtf_order_images i join public.dtf_orders o on o.id=i.order_id
   where i.storage_path=p_key and i.storage='r2' and i.r2_deleted_at is null
   and o.status::text in ('cancelled','rejected') and public.dtf_can_see_order(i.order_id))
  or (public.dtf_is_staff_admin() and public.dtf_object_file_useless(p_key))
 ),false)$$;

create or replace function public.dtf_r2_mark_deleted(p_key text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
 if dtf_r2_can_delete(p_key) then
  update dtf_order_images set r2_deleted_at=now() where storage_path=p_key and r2_deleted_at is null;
  update dtf_object_files set r2_deleted_at=now() where key=p_key and r2_deleted_at is null;
 end if;
end$$;

create or replace function public.dtf_r2_cancelled_keys() returns setof text
language sql stable security definer set search_path to '' as $$
 select * from (select i.storage_path from public.dtf_order_images i join public.dtf_orders o on o.id=i.order_id
 where auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer')
   and i.storage='r2' and i.r2_deleted_at is null and i.storage_path is not null
   and o.status::text in ('cancelled','rejected') and public.dtf_can_see_order(i.order_id)
 union all
 select f.key from public.dtf_object_files f where public.dtf_is_staff_admin() and f.r2_deleted_at is null and public.dtf_object_file_useless(f.key)) z limit 200$$;

create or replace function public.dtf_object_board() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare yal boolean;
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in('admin','manager'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 select default_carrier='yalidine' into yal from dtf_ship_config where id=1;
 return coalesce((select jsonb_agg((to_jsonb(q)-'payload'-'decided_by')||jsonb_build_object('client_name',c.full_name,'client_code',c.client_code,'client_phone',coalesce(nullif(q.ship_phone,''),c.phone),
  'status',o.status,'amount',o.print_amount,'fee',o.delivery_fee,'paid',o.amount_paid,'press_done',o.press_qty_done,'press_total',o.press_qty_total,'promised_at',o.promised_at,'return_reason',o.return_reason,'moved_at',coalesce(o.updated_at,q.created_at),
  'designer',(select full_name from dtf_profiles where id=o.designer_id),'originals',dtf_object_originals(q.id),
  'fee_hint',case when q.delivery_mode='pickup' or coalesce(yal,false) then 0 else coalesce((select case when q.delivery_mode='stopdesk' then coalesce(m.desk,s.desk) else coalesce(m.home,s.home) end from dtf_ship_rates s left join dtf_ship_communes m on m.wilaya_code=s.wilaya_code and lower(m.name)=lower(trim(coalesce(q.ship_commune,''))) where s.wilaya_code=dtf_wilaya_code(q.ship_wilaya) limit 1),0) end)
  order by q.created_at) from dtf_object_requests q join dtf_profiles c on c.id=q.client_id left join dtf_orders o on o.id=q.order_id
  where q.state='waiting' or (q.state='confirmed' and o.status::text not in('delivered','cancelled','rejected'))),'[]'::jsonb);
end$$;

revoke all on function public.dtf_object_begin(uuid),public.dtf_object_file_drop(text),public.dtf_object_can_upload(uuid,uuid),public.dtf_object_request_v2(uuid,jsonb),public.dtf_object_originals(uuid),public.dtf_object_order_files(uuid),public.dtf_object_file_useless(text) from public,anon,authenticated;
grant execute on function public.dtf_object_begin(uuid),public.dtf_object_file_drop(text),public.dtf_object_request_v2(uuid,jsonb),public.dtf_object_order_files(uuid) to authenticated;

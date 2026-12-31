-- Téléchargement d'une commande d'objet dans un dossier du poste (date / client / fichiers), puis effacement immédiat dans R2.
-- Le poste déclare chaque original écrit et vérifié ; seul un original déclaré avec sa taille exacte devient effaçable.
alter table public.dtf_object_files add column if not exists saved_at timestamptz, add column if not exists saved_by uuid, add column if not exists saved_host text, add column if not exists saved_path text;

create or replace function public.dtf_object_originals(p_id uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('key',f.key,'name',f.file_name,'size',f.file_size,'studio',f.studio,'gone',f.r2_deleted_at is not null,'saved_at',f.saved_at,'host',f.saved_host,'path',f.saved_path,'saved_by',(select p.full_name from public.dtf_profiles p where p.id=f.saved_by)) order by f.studio desc,f.created_at),'[]'::jsonb) from public.dtf_object_files f where f.request_id=p_id and f.removed_at is null$$;

create or replace function public.dtf_object_order_files(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare q public.dtf_object_requests;
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in('admin','manager','designer','printer'),false) or not public.dtf_can_see_order(p_order) then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into q from public.dtf_object_requests where order_id=p_order; if not found then return null;end if;
 return (to_jsonb(q)-'payload'-'decided_by'-'decided_at'-'reject_reason')||jsonb_build_object('originals',public.dtf_object_originals(q.id),
  'client_name',(select c.full_name from public.dtf_profiles c where c.id=q.client_id),'client_phone',coalesce(nullif(q.ship_phone,''),(select c.phone from public.dtf_profiles c where c.id=q.client_id)),
  'promised_at',(select o.promised_at from public.dtf_orders o where o.id=q.order_id));
end$$;

create or replace function public.dtf_object_files_saved(p_id uuid,p_host text,p_files jsonb) returns integer
language plpgsql security definer set search_path to '' as $$
declare q public.dtf_object_requests; x jsonb; n integer:=0;
begin
 select * into q from public.dtf_object_requests where id=p_id;
 if auth.uid() is null or q.id is null or not coalesce(public.dtf_is_staff_admin() or (public.dtf_my_role()::text in('designer','printer') and q.order_id is not null and public.dtf_can_see_order(q.order_id)),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 if length(trim(coalesce(p_host,''))) not between 1 and 120 or jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) not between 1 and 10 then raise exception 'بيانات الحفظ غير صحيحة';end if;
 for x in select value from jsonb_array_elements(p_files) loop
  if length(coalesce(x->>'path','')) not between 1 and 600 or coalesce(x->>'size','') !~ '^[0-9]{1,12}$' then raise exception 'بيانات الحفظ غير صحيحة';end if;
  update public.dtf_object_files f set saved_at=now(),saved_by=auth.uid(),saved_host=trim(p_host),saved_path=x->>'path' where f.key=x->>'key' and f.request_id=p_id and f.file_size=(x->>'size')::bigint and f.removed_at is null and f.r2_deleted_at is null;
  if not found then raise exception 'الملف المحفوظ لا يطابق ملف الزبون';end if;
  n:=n+1;
 end loop;
 return n;
end$$;

create or replace function public.dtf_object_file_useless(p_key text) returns boolean
language sql stable security definer set search_path to '' as $$
 select coalesce((select f.removed_at is not null or f.saved_at is not null or (d.submitted_at is null and d.created_at<now()-interval '7 days') or q.state='rejected' or o.status::text in('cancelled','rejected') or (o.status::text='delivered' and o.updated_at<now()-interval '30 days')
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
  or exists(select 1 from public.dtf_object_files f where f.key=p_key and f.saved_at is not null and f.saved_by=auth.uid() and f.r2_deleted_at is null)
 ),false)$$;

revoke all on function public.dtf_object_files_saved(uuid,text,jsonb) from public,anon;
grant execute on function public.dtf_object_files_saved(uuid,text,jsonb) to authenticated;

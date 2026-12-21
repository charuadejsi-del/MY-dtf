-- 081: manual and automatic PC downloads share the existing relay; no historical file deletion.
CREATE OR REPLACE FUNCTION public.dtf_relay_claim(p_host text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb;
begin
  if coalesce(dtf_my_role() in ('admin','manager','printer'), false) is false then raise exception 'غير مسموح'; end if;
  with c as (
    update dtf_order_images x set relay_claimed_at = now(), relay_claimed_by = left(p_host, 80)
     where x.id in (select y.id from dtf_order_images y where y.storage = 'r2' and y.relay_state = 'pending' and y.r2_deleted_at is null
                      and public.dtf_can_see_order(y.order_id) and not nexus_group_private.is_draft(y.order_id) and not exists (select 1 from dtf_orders mo where mo.id=y.order_id and mo.order_source='counter' and mo.needs_design and mo.status in ('new','in_design')) and (y.relay_claimed_at is null or y.relay_claimed_at < now() - interval '30 minutes' or y.relay_claimed_by = left(p_host, 80))
                    order by y.id limit 5 for update skip locked)
    returning x.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'key', c.storage_path, 'file_name', c.file_name, 'size', c.file_size, 'quantity', c.quantity,
           'order_id', o.id, 'code', o.code, 'client', p.full_name)), '[]'::jsonb) into r
    from c join dtf_orders o on o.id = c.order_id join dtf_profiles p on p.id = o.client_id;
  return r;
end $function$
;
create schema if not exists nexus_relay_private;
revoke all on schema nexus_relay_private from public,anon,authenticated;
create table if not exists nexus_relay_private.verified_files(
 image_id uuid primary key references public.dtf_order_images(id) on delete cascade,
 pc_path text not null, pc_host text not null, size_bytes bigint not null check(size_bytes>0),
 verified_by uuid not null, verified_at timestamptz not null default now()
);
alter table nexus_relay_private.verified_files enable row level security;
revoke all on nexus_relay_private.verified_files from public,anon,authenticated;
-- A client upload must not supply its own transfer or deletion metadata.
create or replace function public.dtf_relay_mark_trg()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.storage='r2' then new.relay_state:='pending';else new.relay_state:=null;end if;
 new.relay_claimed_at:=null;new.relay_claimed_by:=null;new.relayed_at:=null;new.pc_path:=null;new.pc_host:=null;new.r2_deleted_at:=null;new.pc_deleted_at:=null;
 return new;
end$$;
create or replace function public.dtf_relay_claim_one(p_image uuid,p_host text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.dtf_order_images; n text; code bigint;
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager','designer','printer'),false) or nullif(trim(p_host),'') is null then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into i from public.dtf_order_images where id=p_image for update;
 if not found or i.storage<>'r2' or not public.dtf_can_see_order(i.order_id) or nexus_group_private.is_draft(i.order_id) then raise exception 'غير مسموح' using errcode='42501';end if;
 if i.relay_state='done' then
 return jsonb_build_object('done',true,'path',i.pc_path,'host',i.pc_host,'size',i.file_size,'deleted',i.r2_deleted_at is not null);
 end if;
 if i.r2_deleted_at is not null then raise exception 'الملف غير متاح';end if;
 if i.relay_claimed_at>now()-interval '30 minutes' and i.relay_claimed_by is distinct from left(p_host,80) then raise exception 'جاري تنزيل الملف على حاسوب آخر';end if;
 if exists(select 1 from public.dtf_orders o where o.id=i.order_id and o.order_source='counter' and o.needs_design and o.status in ('new','in_design')) then
 return jsonb_build_object('keep_cloud',true);
 end if;
 update public.dtf_order_images set relay_claimed_at=now(),relay_claimed_by=left(p_host,80) where id=i.id;
 select o.code,p.full_name into code,n from public.dtf_orders o join public.dtf_profiles p on p.id=o.client_id where o.id=i.order_id;
 return jsonb_build_object('id',i.id,'key',i.storage_path,'file_name',i.file_name,'size',i.file_size,'quantity',i.quantity,'code',code,'client',n);
end$$;
create or replace function public.dtf_relay_done_checked(p_image uuid,p_path text,p_host text,p_size bigint)
returns void language plpgsql security definer set search_path='' as $$
declare i public.dtf_order_images;
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager','designer','printer'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into i from public.dtf_order_images where id=p_image for update;
 if not found or i.storage<>'r2' or not public.dtf_can_see_order(i.order_id) or nexus_group_private.is_draft(i.order_id) or i.relay_claimed_by is distinct from left(p_host,80) or i.relay_claimed_at is null or nullif(trim(p_host),'') is null or nullif(trim(p_path),'') is null or length(p_path)>400 or p_size is null or p_size<=0 or (i.file_size is not null and i.file_size<>p_size) then raise exception 'تعذر تأكيد حفظ الملف' using errcode='42501';end if;
 if i.relay_state='done' and (i.pc_path is distinct from p_path or i.pc_host is distinct from left(p_host,80) or i.pc_deleted_at is not null) then
 raise exception 'الملف محفوظ على حاسوب آخر';
 end if;
 if exists(select 1 from public.dtf_orders o where o.id=i.order_id and o.order_source='counter' and o.needs_design and o.status in ('new','in_design')) then raise exception 'التصميم قيد الإنجاز';end if;
 update public.dtf_order_images set relay_state='done',relayed_at=now(),pc_path=p_path,pc_host=left(p_host,80),file_size=coalesce(file_size,p_size) where id=i.id;
 insert into nexus_relay_private.verified_files(image_id,pc_path,pc_host,size_bytes,verified_by) values(i.id,p_path,left(p_host,80),p_size,auth.uid())
 on conflict(image_id) do update set pc_path=excluded.pc_path,pc_host=excluded.pc_host,size_bytes=excluded.size_bytes,verified_by=excluded.verified_by,verified_at=now();
end$$;
create or replace function public.dtf_relay_pending_delete(p_host text)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'key',i.storage_path,'path',i.pc_path,'size',i.file_size)),'[]'::jsonb)
 from (select * from public.dtf_order_images x where auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and x.storage='r2' and x.relay_state='done' and x.r2_deleted_at is null and x.pc_deleted_at is null and x.pc_host=left(p_host,80) and x.file_size>0 and public.dtf_can_see_order(x.order_id) order by x.relayed_at limit 20)i
$$;
create or replace function public.dtf_r2_can_delete(p_key text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and exists(select 1 from public.dtf_order_images i join nexus_relay_private.verified_files v on v.image_id=i.id and v.pc_path=i.pc_path and v.pc_host=i.pc_host and v.size_bytes=i.file_size where i.storage_path=p_key and i.storage='r2' and i.relay_state='done' and nullif(trim(i.pc_path),'') is not null and nullif(trim(i.pc_host),'') is not null and i.pc_deleted_at is null and public.dtf_can_see_order(i.order_id)),false)
$$;
revoke all on function public.dtf_relay_claim_one(uuid,text),public.dtf_relay_done_checked(uuid,text,text,bigint),public.dtf_relay_pending_delete(text),public.dtf_r2_can_delete(text) from public,anon,authenticated;
grant execute on function public.dtf_relay_claim_one(uuid,text),public.dtf_relay_done_checked(uuid,text,text,bigint),public.dtf_relay_pending_delete(text),public.dtf_r2_can_delete(text) to authenticated;
-- Preserve old installations while preventing their legacy receipt from overwriting a completed transfer.
create or replace function public.dtf_relay_done(p_image uuid,p_path text,p_host text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager','printer'),false) or nullif(trim(p_path),'') is null or length(p_path)>400 or nullif(trim(p_host),'') is null then raise exception 'غير مسموح';end if;
 update public.dtf_order_images set relay_state='done',relayed_at=now(),pc_path=p_path,pc_host=left(p_host,80)
 where id=p_image and storage='r2' and relay_state='pending' and relay_claimed_by=left(p_host,80) and public.dtf_can_see_order(order_id) and not nexus_group_private.is_draft(order_id);
 if not found and not exists(select 1 from public.dtf_order_images where id=p_image and relay_state='done' and pc_path=p_path and pc_host=left(p_host,80) and public.dtf_can_see_order(order_id)) then raise exception 'تعذر تأكيد الملف';end if;
end$$;
-- No local retention purge while a cloud deletion is still awaiting confirmation.
create or replace function public.dtf_relay_expired(p_host text,p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(public.dtf_my_role()::text in ('admin','manager','printer'),false) then raise exception 'غير مسموح';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'path',i.pc_path))
 from public.dtf_order_images i join public.dtf_orders o on o.id=i.order_id
 where i.pc_path is not null and i.pc_deleted_at is null and i.r2_deleted_at is not null and i.pc_host=left(p_host,80)
 and o.status in ('delivered','rejected','cancelled') and o.updated_at<now()-make_interval(days=>greatest(coalesce(p_days,30),1))),'[]'::jsonb);
end$$;
notify pgrst,'reload schema';

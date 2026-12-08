-- 082: manual-only R2 acquisition, exclusive time-limited per-file ticket.
create table if not exists nexus_relay_private.manual_leases(
 image_id uuid primary key references public.dtf_order_images(id) on delete cascade,
 ticket uuid not null unique, actor uuid not null, host text not null, expires_at timestamptz not null
);
alter table nexus_relay_private.manual_leases enable row level security;
revoke all on nexus_relay_private.manual_leases from public,anon,authenticated;
create table if not exists nexus_relay_private.legacy_release_audit(
 image_id uuid primary key, old_row jsonb not null, released_at timestamptz not null default now()
);
alter table nexus_relay_private.legacy_release_audit enable row level security;
revoke all on nexus_relay_private.legacy_release_audit from public,anon,authenticated;
-- Old Windows builds must never reserve automatically.
create or replace function public.dtf_relay_claim(p_host text) returns jsonb
language sql stable security definer set search_path='' as $$select '[]'::jsonb$$;
create or replace function public.dtf_relay_claim_one(p_image uuid,p_host text) returns jsonb
language plpgsql security definer set search_path='' as $$begin raise exception 'حدّث برنامج Windows لتنزيل الملفات يدوياً';end$$;
create or replace function public.dtf_relay_done(p_image uuid,p_path text,p_host text) returns void
language plpgsql security definer set search_path='' as $$begin raise exception 'حدّث برنامج Windows';end$$;
create or replace function public.dtf_relay_done_checked(p_image uuid,p_path text,p_host text,p_size bigint) returns void
language plpgsql security definer set search_path='' as $$begin raise exception 'حدّث برنامج Windows';end$$;
create or replace function public.dtf_download_claim(p_image uuid,p_host text,p_ticket uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.dtf_order_images; l nexus_relay_private.manual_leases; n text; c bigint;
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager','designer','printer'),false) or nullif(trim(p_host),'') is null or length(p_host)>80 or p_ticket is null then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into i from public.dtf_order_images where id=p_image for update;
 if not found or i.storage<>'r2' or not public.dtf_can_see_order(i.order_id) or nexus_group_private.is_draft(i.order_id) then raise exception 'غير مسموح' using errcode='42501';end if;
 if i.relay_state='done' or i.r2_deleted_at is not null then
 return jsonb_build_object('state','owned','host',i.pc_host,'path',case when i.pc_host=p_host then i.pc_path end,'size',i.file_size,'deleted',i.r2_deleted_at is not null,'verified',exists(select 1 from nexus_relay_private.verified_files v where v.image_id=i.id));
 end if;
 select * into l from nexus_relay_private.manual_leases where image_id=i.id;
 if found and l.expires_at>now() and (l.ticket<>p_ticket or l.actor<>auth.uid() or l.host<>p_host) then
 return jsonb_build_object('state','busy','host',l.host);
 end if;
 insert into nexus_relay_private.manual_leases(image_id,ticket,actor,host,expires_at) values(i.id,p_ticket,auth.uid(),p_host,now()+interval '10 minutes')
 on conflict(image_id) do update set ticket=excluded.ticket,actor=excluded.actor,host=excluded.host,expires_at=excluded.expires_at;
 update public.dtf_order_images set relay_claimed_at=now(),relay_claimed_by=p_host where id=i.id;
 select o.code,p.full_name into c,n from public.dtf_orders o join public.dtf_profiles p on p.id=o.client_id where o.id=i.order_id;
 return jsonb_build_object('state','claimed','id',i.id,'key',i.storage_path,'file_name',i.file_name,'size',i.file_size,'quantity',i.quantity,'code',c,'client',n);
end$$;
create or replace function public.dtf_download_renew(p_image uuid,p_ticket uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update nexus_relay_private.manual_leases l set expires_at=now()+interval '10 minutes'
 where image_id=p_image and ticket=p_ticket and actor=auth.uid() and expires_at>now()
 and exists(select 1 from public.dtf_order_images i where i.id=l.image_id and i.relay_state='pending' and public.dtf_can_see_order(i.order_id));
 return found;
end$$;
create or replace function public.dtf_download_release(p_image uuid,p_ticket uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.dtf_order_images where id=p_image for update;
 delete from nexus_relay_private.manual_leases where image_id=p_image and ticket=p_ticket and actor=auth.uid();
 if not found then return false;end if;
 update public.dtf_order_images set relay_claimed_at=null,relay_claimed_by=null where id=p_image and relay_state='pending';
 return true;
end$$;
create or replace function public.dtf_download_allowed(p_key text,p_ticket uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and p_ticket is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and exists(
 select 1 from public.dtf_order_images i join nexus_relay_private.manual_leases l on l.image_id=i.id
 where i.storage='r2' and i.storage_path=p_key and i.relay_state='pending' and i.r2_deleted_at is null and l.ticket=p_ticket and l.actor=auth.uid() and l.expires_at>now() and public.dtf_can_see_order(i.order_id)),false)
$$;
create or replace function public.dtf_download_finish(p_image uuid,p_ticket uuid,p_path text,p_size bigint)
returns void language plpgsql security definer set search_path='' as $$
declare i public.dtf_order_images;l nexus_relay_private.manual_leases;
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role()::text in ('admin','manager','designer','printer'),false) or nullif(trim(p_path),'') is null or length(p_path)>400 or p_size is null or p_size<=0 then raise exception 'غير مسموح';end if;
 select * into i from public.dtf_order_images where id=p_image for update;
 if not found or i.storage<>'r2' or not public.dtf_can_see_order(i.order_id) or (i.file_size is not null and i.file_size<>p_size) then raise exception 'تعذر تأكيد الملف';end if;
 -- idempotent retry of a committed receipt, authenticated to the same actor and ticket.
 select * into l from nexus_relay_private.manual_leases where image_id=i.id and ticket=p_ticket and actor=auth.uid();
 if not found then raise exception 'انتهى حجز التنزيل';end if;
 if i.relay_state='done' then
 if i.pc_path=p_path and i.pc_host=l.host and i.file_size=p_size and exists(select 1 from nexus_relay_private.verified_files v where v.image_id=i.id and v.verified_by=auth.uid()) then return;end if;
 raise exception 'تم تحميل الملف مسبقاً';
 end if;
 -- A saved receipt may finish after timeout if no other ticket replaced its lease.
 if i.r2_deleted_at is not null then raise exception 'انتهى حجز التنزيل';end if;
 update public.dtf_order_images set relay_state='done',relayed_at=now(),pc_path=p_path,pc_host=l.host,file_size=coalesce(file_size,p_size) where id=i.id;
 insert into nexus_relay_private.verified_files(image_id,pc_path,pc_host,size_bytes,verified_by) values(i.id,p_path,l.host,p_size,auth.uid())
 on conflict(image_id) do update set pc_path=excluded.pc_path,pc_host=excluded.pc_host,size_bytes=excluded.size_bytes,verified_by=excluded.verified_by,verified_at=now();
end$$;
create or replace function public.dtf_relay_pending_delete(p_host text)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'key',i.storage_path,'path',i.pc_path,'size',i.file_size)),'[]'::jsonb)
 from (select x.* from public.dtf_order_images x join nexus_relay_private.verified_files v on v.image_id=x.id and v.pc_path=x.pc_path and v.pc_host=x.pc_host and v.size_bytes=x.file_size
 where auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and x.storage='r2' and x.relay_state='done' and x.r2_deleted_at is null and x.pc_deleted_at is null and x.pc_host=left(p_host,80) and public.dtf_can_see_order(x.order_id)
 and not exists(select 1 from public.dtf_orders o where o.id=x.order_id and o.order_source='counter' and o.needs_design and o.status in ('new','in_design')) order by x.relayed_at limit 20)i
$$;
create or replace function public.dtf_r2_can_delete(p_key text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and exists(
 select 1 from public.dtf_order_images i join nexus_relay_private.verified_files v on v.image_id=i.id and v.pc_path=i.pc_path and v.pc_host=i.pc_host and v.size_bytes=i.file_size
 where i.storage_path=p_key and i.storage='r2' and i.relay_state='done' and i.pc_deleted_at is null and public.dtf_can_see_order(i.order_id)
 and not exists(select 1 from public.dtf_orders o where o.id=i.order_id and o.order_source='counter' and o.needs_design and o.status in ('new','in_design'))),false)
$$;
revoke all on function public.dtf_download_claim(uuid,text,uuid),public.dtf_download_renew(uuid,uuid),public.dtf_download_release(uuid,uuid),public.dtf_download_allowed(text,uuid),public.dtf_download_finish(uuid,uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.dtf_download_claim(uuid,text,uuid),public.dtf_download_renew(uuid,uuid),public.dtf_download_release(uuid,uuid),public.dtf_download_allowed(text,uuid),public.dtf_download_finish(uuid,uuid,text,bigint) to authenticated;
-- Retain the only local copy; old applications cannot automatically purge it.
create or replace function public.dtf_relay_expired(p_host text,p_days integer default 30) returns jsonb language sql stable security definer set search_path='' as $$select '[]'::jsonb$$;
notify pgrst,'reload schema';

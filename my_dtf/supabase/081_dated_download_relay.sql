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
 if i.relay_state='done' then
 if i.pc_path=p_path and i.pc_host=left(p_host,80) then return;end if;
 raise exception 'الملف محفوظ على حاسوب آخر';
 end if;
 if exists(select 1 from public.dtf_orders o where o.id=i.order_id and o.order_source='counter' and o.needs_design and o.status in ('new','in_design')) then raise exception 'التصميم قيد الإنجاز';end if;
 update public.dtf_order_images set relay_state='done',relayed_at=now(),pc_path=p_path,pc_host=left(p_host,80),file_size=coalesce(file_size,p_size) where id=i.id;
end$$;
create or replace function public.dtf_relay_pending_delete(p_host text)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'key',i.storage_path,'path',i.pc_path,'size',i.file_size)),'[]'::jsonb)
 from (select * from public.dtf_order_images x where auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and x.storage='r2' and x.relay_state='done' and x.r2_deleted_at is null and x.pc_deleted_at is null and x.pc_host=left(p_host,80) and x.file_size>0 and public.dtf_can_see_order(x.order_id) order by x.relayed_at limit 20)i
$$;
create or replace function public.dtf_r2_can_delete(p_key text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and exists(select 1 from public.dtf_order_images i where i.storage_path=p_key and i.storage='r2' and i.relay_state='done' and nullif(trim(i.pc_path),'') is not null and nullif(trim(i.pc_host),'') is not null and i.pc_deleted_at is null and public.dtf_can_see_order(i.order_id)),false)
$$;
revoke all on function public.dtf_relay_claim_one(uuid,text),public.dtf_relay_done_checked(uuid,text,text,bigint),public.dtf_relay_pending_delete(text),public.dtf_r2_can_delete(text) from public,anon,authenticated;
grant execute on function public.dtf_relay_claim_one(uuid,text),public.dtf_relay_done_checked(uuid,text,text,bigint),public.dtf_relay_pending_delete(text),public.dtf_r2_can_delete(text) to authenticated;
notify pgrst,'reload schema';

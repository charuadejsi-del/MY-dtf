begin;
insert into storage.buckets(id,name,public,file_size_limit) values('eco-designs','eco-designs',false,52428800) on conflict(id) do nothing;
alter table public.eco_orders add column proof_ref text;
create function public.eco_file_read(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.dtf_my_role() is not null and (split_part(p_path,'/',1)=auth.uid()::text or exists(select 1 from public.eco_orders o where (o.file_ref=p_path or o.proof_ref=p_path) and (public.dtf_my_role() in ('admin','manager') or (public.dtf_my_role()='client' and o.client_id=auth.uid()) or (public.dtf_my_role()='designer' and o.designer_id=auth.uid()) or (public.dtf_my_role()='printer' and exists(select 1 from public.eco_machines m where m.id=o.machine_id and m.operator_id=auth.uid() and m.active)))))
$$;
revoke all on function public.eco_file_read(text) from public,anon;
grant execute on function public.eco_file_read(text) to authenticated;
create policy eco_design_upload on storage.objects for insert to authenticated with check(bucket_id='eco-designs' and (storage.foldername(name))[1]=auth.uid()::text and public.dtf_my_role() is not null);
create policy eco_design_read on storage.objects for select to authenticated using(bucket_id='eco-designs' and public.eco_file_read(name));
create function public.eco_set_proof(p_id uuid,p_path text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.dtf_my_role()::text,'') not in ('admin','manager','designer') then raise exception 'غير مسموح';end if;
 if split_part(p_path,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='eco-designs' and name=p_path) then raise exception 'ملف غير صالح';end if;
 update public.eco_orders set proof_ref=p_path,updated_at=now() where id=p_id and status='design' and (public.dtf_my_role() in ('admin','manager') or designer_id=auth.uid());
 if not found then raise exception 'الطلبية غير متاحة';end if;
end $$;
revoke all on function public.eco_set_proof(uuid,text) from public,anon;
grant execute on function public.eco_set_proof(uuid,text) to authenticated;
CREATE OR REPLACE FUNCTION public.eco_order_create(p_material uuid, p_width numeric, p_length numeric, p_qty integer, p_note text, p_finish text, p_file text, p_client uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.eco_materials; client uuid; oid uuid; role_name text:=public.dtf_my_role()::text;
begin
 if auth.uid() is null or coalesce(role_name,'') not in ('admin','manager','client') then raise exception 'غير مسموح';end if;
 client:=case when role_name='client' then auth.uid() else p_client end;
 if not exists(select 1 from public.dtf_profiles where id=client and role='client' and active) then raise exception 'زبون غير صالح';end if;
 select * into t from public.eco_materials where id=p_material and active;
 if t.id is null or t.price_m2 is null then raise exception 'لم يُحدد سعر المادة بعد';end if;
 if nullif(trim(p_file),'') is not null and (split_part(p_file,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='eco-designs' and name=p_file)) then raise exception 'ملف غير صالح';end if;
 insert into public.eco_orders(client_id,material_id,width_cm,length_cm,quantity,price_m2,note,finish_note,file_ref) values(client,p_material,p_width,p_length,p_qty,t.price_m2,left(p_note,2000),left(p_finish,1000),left(p_file,500)) returning id into oid;
 insert into public.eco_order_events(order_id,status,actor) values(oid,'new',auth.uid());return oid;
end $function$;
commit;
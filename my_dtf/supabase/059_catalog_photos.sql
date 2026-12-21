-- Product photos are intentionally public catalog assets, never customer artwork.
alter table public.dtf_products add column if not exists photo_url text;
create or replace function public.dtf_client_catalog() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or dtf_my_role() is distinct from 'client' then raise exception 'خاص بالزبائن';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'service_id',p.service_id,'photo_url',p.photo_url,'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'color',v.color,'stock',v.stock,'sale_price',v.sale_price) order by v.label,v.color) from dtf_product_variants v where v.product_id=p.id and v.active),'[]'::jsonb)) order by p.name) from dtf_products p join dtf_services s on s.id=p.service_id where p.active and s.active),'[]'::jsonb);
end $$;

create or replace function public.dtf_manual_catalog(p_service text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if not coalesce(dtf_is_counter(),false) then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'service_id',p.service_id,'active',p.active,'photo_url',p.photo_url,'variants',
 coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'color',v.color,'stock',v.stock,'low_stock',v.low_stock,'sale_price',v.sale_price,'active',v.active,'purchase_price',case when dtf_my_role()='admin' then v.purchase_price else null end) order by v.label) from dtf_product_variants v where v.product_id=p.id and (v.active or dtf_my_role()='admin')),'[]'::jsonb))
 order by p.name) from dtf_products p where (p_service is null or p.service_id=p_service) and (p.active or dtf_my_role()='admin')),'[]'::jsonb);
end $$;

create function public.dtf_product_photo_set(p_id uuid,p_url text) returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or dtf_my_role() is distinct from 'admin' then raise exception 'خاص بالمدير';end if;
 if p_url is not null and (p_url !~ ('^https://rgvstogngayhbyvijrbd\.supabase\.co/storage/v1/object/public/dtf-catalog/'||p_id::text||'/[a-f0-9-]{36}\.(png|jpg|webp)$')) then raise exception 'رابط صورة غير صالح';end if;
 update dtf_products set photo_url=p_url where id=p_id;
 if not found then raise exception 'منتج غير موجود';end if;
end $$;
revoke all on function public.dtf_product_photo_set(uuid,text) from public,anon,authenticated;
grant execute on function public.dtf_product_photo_set(uuid,text) to authenticated;
-- The disposable SQL fixture has no Supabase Storage schema.
do $$ begin
 if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('dtf-catalog','dtf-catalog',true,5242880,array['image/png','image/jpeg','image/webp']) on conflict(id) do nothing;
  execute 'create policy "dtf catalog admin upload" on storage.objects for insert to authenticated with check (bucket_id = ''dtf-catalog'' and auth.uid() is not null and public.dtf_my_role() = ''admin'')';
 end if;
end $$;
notify pgrst,'reload schema';

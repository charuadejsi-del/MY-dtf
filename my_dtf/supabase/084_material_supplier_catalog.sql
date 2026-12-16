-- Prepared but do not deploy until the production connection and tests are available.
create schema if not exists nexus_materials_private;
revoke all on schema nexus_materials_private from public,anon,authenticated;
create table if not exists nexus_materials_private.supplier_catalog(
 supplier_id uuid not null references public.dtf_suppliers(id) on delete cascade,
 material text not null check(material in ('dtf-film','dtf-ink','dtf-powder','uv-a','uv-b','uv-ink','uv-varnish','sub-paper','sub-ink')),
 primary key(supplier_id,material)
);
alter table nexus_materials_private.supplier_catalog enable row level security;
revoke all on nexus_materials_private.supplier_catalog from public,anon,authenticated;
create or replace function public.dtf_material_catalog() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 return jsonb_build_object('suppliers',coalesce((select jsonb_object_agg(supplier_id,items) from (select supplier_id,jsonb_agg(material order by material) items from nexus_materials_private.supplier_catalog group by supplier_id)x),'{}'::jsonb));
end$$;
create or replace function public.dtf_material_supplier_save(p_supplier uuid,p_items text[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 perform 1 from public.dtf_suppliers where id=p_supplier for update;
 if not found then raise exception 'المورد غير موجود';end if;
 if p_items is null or cardinality(p_items)>9 or exists(select 1 from unnest(p_items)x where x is null or x not in ('dtf-film','dtf-ink','dtf-powder','uv-a','uv-b','uv-ink','uv-varnish','sub-paper','sub-ink')) then raise exception 'مواد غير صالحة';end if;
 delete from nexus_materials_private.supplier_catalog where supplier_id=p_supplier;
 insert into nexus_materials_private.supplier_catalog(supplier_id,material) select p_supplier,x from unnest(p_items)x group by x;
end$$;
revoke all on function public.dtf_material_catalog(),public.dtf_material_supplier_save(uuid,text[]) from public,anon,authenticated;
grant execute on function public.dtf_material_catalog(),public.dtf_material_supplier_save(uuid,text[]) to authenticated;
notify pgrst,'reload schema';

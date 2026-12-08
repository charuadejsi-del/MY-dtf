-- CUSTOM STUDIO: preserve every product/design association through the existing quote flow.
-- No stock, pricing, PrintExp or existing quote logic is replaced.
create schema nexus_custom_private;
revoke all on schema nexus_custom_private from public,anon,authenticated;
create table nexus_custom_private.requests(
 id uuid primary key references public.dtf_client_quotes(id),actor uuid not null,payload jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table nexus_custom_private.requests enable row level security;
revoke all on nexus_custom_private.requests from public,anon,authenticated;

create function public.dtf_client_quote_request_v2(p_id uuid,p_items jsonb,p_note text)
returns uuid language plpgsql security definer set search_path='' as $$
declare x jsonb;d jsonb; designs jsonb; all_designs jsonb:='[]'; normalized jsonb:='[]'; payload jsonb;
 old nexus_custom_private.requests;q public.dtf_client_quotes; i integer:=0; n integer:=0; path text;zone text;
begin
 if auth.uid() is null or public.dtf_my_role()::text is distinct from 'client' then raise exception 'خاص بالزبائن' using errcode='42501';end if;
 if p_id is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 30 or length(coalesce(p_note,''))>2000 then raise exception 'بيانات الطلب غير صحيحة';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text,0));
 payload:=jsonb_build_object('items',p_items,'note',trim(coalesce(p_note,'')));
 select * into old from nexus_custom_private.requests where id=p_id;
 if found then
  if old.actor<>auth.uid() or old.payload<>payload then raise exception 'رقم الطلب مستخدم';end if;
  return p_id;
 end if;
 if exists(select 1 from public.dtf_client_quotes where id=p_id) then raise exception 'رقم طلب مستخدم في النظام السابق';end if;
 for x in select value from jsonb_array_elements(p_items) loop
  designs:=coalesce(x->'designs','[]'::jsonb);
  if jsonb_typeof(designs) is distinct from 'array' or jsonb_array_length(designs)>12 then raise exception 'الحد الأقصى 12 تصميم لكل منتج';end if;
  n:=n+jsonb_array_length(designs);if n>30 then raise exception 'الحد الأقصى 30 تصميم للعرض';end if;
  all_designs:='[]';
  for d in select value from jsonb_array_elements(designs) loop
   path:=d->>'path';zone:=d->>'zone';
   if path is null or path not like auth.uid()::text||'/quotes/'||p_id::text||'/%'
    or substring(path from length(auth.uid()::text||'/quotes/'||p_id::text||'/')+1) !~ '^[0-9a-f-]{36}\.(png|jpg|jpeg|webp|pdf)$'
    or zone is null or zone not in ('front','heart','back','right_sleeve','left_sleeve','neck','other')
    or length(coalesce(d->>'name','')) not between 1 and 160 or length(coalesce(d->>'note',''))>300
    or not exists(select 1 from storage.objects s where s.bucket_id='dtf-images' and s.name=path)
   then raise exception 'ملف أو مكان طباعة غير صالح';end if;
   if (d->>'width_cm' is not null and ((d->>'width_cm') !~ '^[0-9]+(\.[0-9]{1,2})?$' or (d->>'width_cm')::numeric not between 0.1 and 1000))
    or (d->>'height_cm' is not null and ((d->>'height_cm') !~ '^[0-9]+(\.[0-9]{1,2})?$' or (d->>'height_cm')::numeric not between 0.1 and 1000))
   then raise exception 'المقاس غير صحيح';end if;
   if exists(select 1 from jsonb_array_elements(all_designs) z where z->>'path'=path) then raise exception 'ملف مكرر';end if;
   all_designs:=all_designs||jsonb_build_array(jsonb_build_object('path',path,'zone',zone,'name',d->>'name','note',coalesce(d->>'note',''),'width_cm',nullif(d->>'width_cm','')::numeric,'height_cm',nullif(d->>'height_cm','')::numeric));
  end loop;
  normalized:=normalized||jsonb_build_array(all_designs);
 end loop;
 -- The existing validated RPC enforces availability, service, role and quote limits.
 perform public.dtf_client_quote_request(p_id,p_items,p_note,null);
 select * into q from public.dtf_client_quotes where id=p_id for update;
 if q.client_id<>auth.uid() or q.state<>'requested' or jsonb_array_length(q.items)<>jsonb_array_length(normalized) then raise exception 'الطلب غير متاح';end if;
 update public.dtf_client_quotes set items=(select jsonb_agg(x.value||jsonb_build_object('designs',normalized->((x.ordinality-1)::integer)) order by x.ordinality) from jsonb_array_elements(q.items) with ordinality x(value,ordinality)) where id=p_id;
 insert into nexus_custom_private.requests(id,actor,payload) values(p_id,auth.uid(),payload);
 return p_id;
end$$;
-- Quote linkage remains validated by existing staff RPC. Designs follow the order without copying files.
create function public.dtf_order_custom_designs(p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o public.dtf_orders;r text;q public.dtf_client_quotes;
begin
 select * into o from public.dtf_orders where id=p_order;
 r:=public.dtf_my_role()::text;
 if auth.uid() is null or o.id is null or r is null or not coalesce((
 r in ('admin','manager') or (r='client' and o.client_id=auth.uid()) or (r='designer' and o.designer_id=auth.uid())
 or (r='printer' and (o.printer_id=auth.uid() or exists(select 1 from public.dtf_machines m where m.id=o.machine_id and m.active and m.assigned_operator_id=auth.uid())))
 or (r='presser' and o.order_type='products' and o.press_qty_total>0 and o.status in ('printing','printed','ready_pickup'))
 ),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into q from public.dtf_client_quotes where order_id=p_order and state='converted';
 if not found then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(jsonb_build_object('product_name',x->>'product_name','variant_name',x->>'variant_name','quantity',x->'quantity','designs',x->'designs')) from jsonb_array_elements(q.items)x where jsonb_typeof(x->'designs')='array' and jsonb_array_length(x->'designs')>0),'[]'::jsonb);
end$$;
revoke all on function public.dtf_client_quote_request_v2(uuid,jsonb,text),public.dtf_order_custom_designs(uuid) from public,anon,authenticated;
grant execute on function public.dtf_client_quote_request_v2(uuid,jsonb,text),public.dtf_order_custom_designs(uuid) to authenticated;
notify pgrst,'reload schema';

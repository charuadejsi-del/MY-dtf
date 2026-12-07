-- Customer shop quote requests, no stock deduction or order creation before staff confirmation.
create table public.dtf_client_quotes(
 id uuid primary key, client_id uuid not null references public.dtf_profiles(id), service_id text not null,
 items jsonb not null, note text not null default '', attachment text, state text not null default 'requested' check(state in ('requested','offered','accepted','declined','converted')),
 amount numeric check(amount>=0), offer_note text, promised_at timestamptz, order_id uuid unique references public.dtf_orders(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.dtf_client_quotes enable row level security;
revoke all on public.dtf_client_quotes from public,anon,authenticated;
create index dtf_client_quotes_owner_idx on public.dtf_client_quotes(client_id,created_at desc);
create function public.dtf_client_catalog() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or dtf_my_role() is distinct from 'client' then raise exception 'خاص بالزبائن';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'service_id',p.service_id,'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'color',v.color,'stock',v.stock,'sale_price',v.sale_price) order by v.label,v.color) from dtf_product_variants v where v.product_id=p.id and v.active),'[]'::jsonb)) order by p.name) from dtf_products p join dtf_services s on s.id=p.service_id where p.active and s.active),'[]'::jsonb);
end $$;
create function public.dtf_client_quote_request(p_id uuid,p_items jsonb,p_note text,p_attachment text default null) returns uuid language plpgsql security definer set search_path=public as $$
declare x jsonb;v dtf_product_variants;p dtf_products; line jsonb; lines jsonb:='[]'; svc text;n integer;orig text;place text;design text;oldq dtf_client_quotes;
begin
 if auth.uid() is null or dtf_my_role() is distinct from 'client' then raise exception 'خاص بالزبائن';end if;
 if p_id is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 30 or length(coalesce(p_note,''))>2000 then raise exception 'بيانات الطلب غير صحيحة';end if;
 if p_attachment is not null and (p_attachment not like auth.uid()::text||'/quotes/'||p_id::text||'/%' or length(p_attachment)>500 or p_attachment~'\.\.') then raise exception 'ملف غير صالح';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into oldq from dtf_client_quotes where id=p_id;
 if found then if oldq.client_id<>auth.uid() then raise exception 'غير مسموح';end if;return p_id;end if;
 if (select count(*) from dtf_client_quotes where client_id=auth.uid() and state in ('requested','offered','accepted'))>=30 then raise exception 'لديك طلبات عرض كثيرة قيد المعالجة';end if;
 for x in select value from jsonb_array_elements(p_items) loop
  select * into v from dtf_product_variants where id=(x->>'variant_id')::uuid and active;
  select * into p from dtf_products where id=v.product_id and active;
  n:=(x->>'quantity')::integer;orig:=x->>'origin';place:=x->>'placement';design:=x->>'design';
  if p.id is null or not exists(select 1 from dtf_services where id=p.service_id and active) or n is null or n not between 1 and 1000 or orig is null or orig not in ('workshop','customer') or place is null or place not in ('front','back','both','other') or design is null or design not in ('ready','modify','new') then raise exception 'اختيار منتج غير صالح';end if;
  if svc is not null and svc<>p.service_id then raise exception 'أرسل طلب عرض منفصلاً لكل خدمة';end if;svc:=p.service_id;
  if orig='workshop' and v.stock<n+coalesce((select sum((z->>'quantity')::integer) from jsonb_array_elements(lines) z where z->>'variant_id'=v.id::text and z->>'origin'='workshop'),0) then raise exception 'المخزون غير كافٍ';end if;
  line:=jsonb_build_object('variant_id',v.id,'product_name',p.name,'variant_name',concat_ws(' · ',v.label,nullif(v.color,'')),'quantity',n,'origin',orig,'placement',place,'design',design,'article_price',case when orig='workshop' then v.sale_price else 0 end);
  lines:=lines||jsonb_build_array(line);
 end loop;
 insert into dtf_client_quotes(id,client_id,service_id,items,note,attachment) values(p_id,auth.uid(),svc,lines,trim(coalesce(p_note,'')),p_attachment);
 insert into dtf_notifications(user_id,order_id,title,body) select id,null,'طلب عرض سعر جديد','طلب منتجات من المتجر — راجع عروض الزبائن' from dtf_profiles where active and role in ('admin','manager');
 return p_id;
end $$;
create function public.dtf_client_quotes_list() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or dtf_my_role() is distinct from 'client' then raise exception 'خاص بالزبائن';end if;
 return coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc) from (select * from dtf_client_quotes where client_id=auth.uid() order by created_at desc limit 100)q),'[]'::jsonb);
end $$;
create function public.dtf_staff_quotes_list() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'غير مسموح';end if;
 return coalesce((select jsonb_agg(to_jsonb(q)||jsonb_build_object('client_name',p.full_name,'client_code',p.client_code) order by q.created_at desc) from (select * from dtf_client_quotes order by created_at desc limit 200)q join dtf_profiles p on p.id=q.client_id),'[]'::jsonb);
end $$;
create function public.dtf_staff_quote_offer(p_id uuid,p_amount numeric,p_note text,p_promised timestamptz) returns void language plpgsql security definer set search_path=public as $$
declare q dtf_client_quotes;
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'غير مسموح';end if;
 if p_amount is null or p_amount<0 or p_amount>100000000 or p_amount<>round(p_amount,2) or p_promised is null or p_promised<=now() or length(trim(coalesce(p_note,''))) not between 1 and 2000 then raise exception 'حدد المبلغ وتفاصيل السعر والموعد';end if;
 select * into q from dtf_client_quotes where id=p_id for update;
 if q.id is null or q.state not in ('requested','offered') then raise exception 'العرض غير قابل للتعديل';end if;
 update dtf_client_quotes set state='offered',amount=p_amount,offer_note=trim(p_note),promised_at=p_promised,updated_at=now() where id=p_id;
 insert into dtf_notifications(user_id,order_id,title,body) values(q.client_id,null,'عرض السعر جاهز','افتح المتجر لمراجعة عرض السعر والموافقة عليه');
end $$;
create function public.dtf_client_quote_decide(p_id uuid,p_accept boolean,p_amount numeric,p_updated timestamptz) returns void language plpgsql security definer set search_path=public as $$
declare q dtf_client_quotes;bad boolean;
begin
 if auth.uid() is null or dtf_my_role() is distinct from 'client' or p_accept is null then raise exception 'غير مسموح';end if;
 select * into q from dtf_client_quotes where id=p_id and client_id=auth.uid() for update;
 if q.id is null or q.state not in ('requested','offered') then raise exception 'العرض غير متاح';end if;
 if p_accept then
  if q.state<>'offered' or q.amount is distinct from p_amount or q.updated_at is distinct from p_updated or q.promised_at<=now() then raise exception 'تغير العرض — حدّث الصفحة';end if;
  select exists(select 1 from (select (x->>'variant_id')::uuid vid,sum((x->>'quantity')::int) n from jsonb_array_elements(q.items)x where x->>'origin'='workshop' group by 1) t left join dtf_product_variants v on v.id=t.vid left join dtf_products p on p.id=v.product_id where v.id is null or not v.active or not p.active or v.stock<t.n) into bad;
  if bad then raise exception 'المخزون تغير؛ تواصل مع الورشة';end if;
 end if;
 update dtf_client_quotes set state=case when p_accept then 'accepted' else 'declined' end,updated_at=now() where id=q.id;
 insert into dtf_notifications(user_id,order_id,title,body) select id,null,case when p_accept then 'وافق الزبون على العرض' else 'رفض الزبون العرض' end,'راجع عروض الزبائن' from dtf_profiles where active and role in ('admin','manager');
end $$;
create function public.dtf_staff_quote_link(p_id uuid,p_code bigint) returns void language plpgsql security definer set search_path=public as $$
declare q dtf_client_quotes;o dtf_orders;
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'غير مسموح';end if;
 select * into q from dtf_client_quotes where id=p_id for update;
 if q.id is null or q.state<>'accepted' then raise exception 'العرض غير مقبول';end if;
 select * into o from dtf_orders where code=p_code and client_id=q.client_id and service_id=q.service_id and order_type='products' and status not in ('cancelled','rejected') for update;
 if o.id is null or coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0)<>q.amount then raise exception 'الطلبية أو المبلغ لا يطابق العرض';end if;
 update dtf_client_quotes set state='converted',order_id=o.id,updated_at=now() where id=q.id;
 insert into dtf_notifications(user_id,order_id,title,body) values(q.client_id,o.id,'تم إنشاء طلبيتك','يمكنك متابعة طلب المنتجات الآن');
end $$;
revoke all on function public.dtf_client_catalog(),public.dtf_client_quote_request(uuid,jsonb,text,text),public.dtf_client_quotes_list(),public.dtf_staff_quotes_list(),public.dtf_staff_quote_offer(uuid,numeric,text,timestamptz),public.dtf_client_quote_decide(uuid,boolean,numeric,timestamptz),public.dtf_staff_quote_link(uuid,bigint) from public,anon,authenticated;
grant execute on function public.dtf_client_catalog(),public.dtf_client_quote_request(uuid,jsonb,text,text),public.dtf_client_quotes_list(),public.dtf_staff_quotes_list(),public.dtf_staff_quote_offer(uuid,numeric,text,timestamptz),public.dtf_client_quote_decide(uuid,boolean,numeric,timestamptz),public.dtf_staff_quote_link(uuid,bigint) to authenticated;
notify pgrst,'reload schema';

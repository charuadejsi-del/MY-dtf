-- 046 — Comptoir manuel. Ne pas appliquer avant validation sur une base de test.
-- L'enum est utilisé via ::text dans cette migration, pour respecter la limite transactionnelle PostgreSQL.
alter type public.dtf_role add value if not exists 'presser';
alter table public.dtf_profiles add column if not exists counter_only boolean not null default false;
alter table public.dtf_profiles add column if not exists auth_user_id uuid references auth.users(id) on delete cascade;
update public.dtf_profiles set auth_user_id=id where not counter_only and auth_user_id is null;
alter table public.dtf_profiles drop constraint if exists dtf_profiles_id_fkey;
alter table public.dtf_profiles add constraint dtf_profile_identity_check check (
 (counter_only and auth_user_id is null and role='client') or (not counter_only and auth_user_id is not null and auth_user_id=id));
create or replace function public.dtf_profile_identity_guard() returns trigger language plpgsql set search_path=public as $$
begin
 if tg_op='INSERT' then
   if new.counter_only then
     if not coalesce(dtf_my_role()::text in ('admin','manager','counter'),false) then raise exception 'غير مسموح'; end if;
     new.auth_user_id:=null;
   else new.auth_user_id:=new.id; end if;
 elsif new.counter_only is distinct from old.counter_only or new.auth_user_id is distinct from old.auth_user_id or new.id is distinct from old.id then
   raise exception 'لا يمكن تغيير هوية الزبون';
 end if;
 return new;
end $$;
create trigger dtf_profile_identity before insert or update on public.dtf_profiles for each row execute function public.dtf_profile_identity_guard();
alter table public.dtf_orders
 add column order_source text not null default 'app' check(order_source in ('app','counter')),
 add column order_type text not null default 'print' check(order_type in ('print','products')),
 add column promised_at timestamptz,
 add column deposit numeric(12,2) not null default 0 check(deposit>=0),
 add column needs_design boolean not null default false,
 add column press_qty_total integer not null default 0 check(press_qty_total>=0),
 add column press_qty_done integer not null default 0 check(press_qty_done>=0 and press_qty_done<=press_qty_total),
 add column price_locked boolean not null default false,
 add column press_released_at timestamptz,
 add column created_by uuid references public.dtf_profiles(id),
 add column request_id uuid unique,
 add constraint dtf_manual_products_check check(order_type<>'products' or (order_source='counter' and promised_at is not null and press_qty_total>0));
create table public.dtf_products(
 id uuid primary key default gen_random_uuid(), service_id text not null references public.dtf_services(id),
 name text not null check(length(trim(name)) between 1 and 120), active boolean not null default true,
 created_at timestamptz not null default now());
create table public.dtf_product_variants(
 id uuid primary key default gen_random_uuid(), product_id uuid not null references public.dtf_products(id),
 label text not null check(length(trim(label)) between 1 and 120), color text,
 stock integer not null default 0 check(stock>=0), low_stock integer not null default 5 check(low_stock>=0),
 purchase_price numeric(12,2) not null default 0 check(purchase_price>=0),
 sale_price numeric(12,2) not null default 0 check(sale_price>=0), active boolean not null default true);
create table public.dtf_order_items(
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.dtf_orders(id),
 variant_id uuid not null references public.dtf_product_variants(id), product_name text not null, variant_name text not null,
 origin text not null check(origin in ('workshop','customer')), quantity integer not null check(quantity between 1 and 100000),
 article_price numeric(12,2) not null check(article_price>=0), print_price numeric(12,2) not null check(print_price>=0),
 press_price numeric(12,2) not null check(press_price>=0), purchase_price numeric(12,2) not null check(purchase_price>=0),
 customer_received integer not null default 0, customer_returned integer not null default 0,
 check((origin='customer' and article_price=0 and customer_received=quantity) or (origin='workshop' and customer_received=0)),
 check(customer_returned between 0 and customer_received));
create index dtf_order_items_order_idx on public.dtf_order_items(order_id);
create table public.dtf_stock_moves(
 id bigint generated always as identity primary key, variant_id uuid not null references public.dtf_product_variants(id),
 order_item_id uuid references public.dtf_order_items(id), kind text not null check(kind in ('purchase','sale','return')),
 qty integer not null check(qty<>0), unit_cost numeric(12,2), actor_id uuid references public.dtf_profiles(id),
 note text, created_at timestamptz not null default now());
create unique index dtf_stock_moves_item_kind_uq on public.dtf_stock_moves(order_item_id,kind) where order_item_id is not null;
create table public.dtf_press_events(
 id bigint generated always as identity primary key, order_id uuid not null references public.dtf_orders(id),
 actor_id uuid not null references public.dtf_profiles(id), qty integer not null check(qty>0),
 request_id uuid not null unique, created_at timestamptz not null default now());
create table public.dtf_manual_drafts(
 id uuid primary key default gen_random_uuid(), created_by uuid not null references public.dtf_profiles(id),
 client_id uuid not null references public.dtf_profiles(id), created_at timestamptz not null default now(),
 committed_at timestamptz);
create table public.dtf_manual_files(
 key text primary key, draft_id uuid not null references public.dtf_manual_drafts(id),
 file_name text not null, file_size bigint not null check(file_size between 1 and 2147483648),
 created_at timestamptz not null default now());
create table public.dtf_order_due_alerts(
 order_id uuid not null references public.dtf_orders(id), kind text not null check(kind in ('soon','late')),
 created_at timestamptz not null default now(), primary key(order_id,kind));
create index dtf_manual_due_idx on public.dtf_orders(promised_at) where order_type='products';
-- Toutes les écritures passent par des fonctions contrôlées.
do $$ declare t text; begin
 foreach t in array array['dtf_products','dtf_product_variants','dtf_order_items','dtf_stock_moves','dtf_press_events','dtf_manual_drafts','dtf_manual_files','dtf_order_due_alerts'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
 end loop;
end $$;
create or replace function public.dtf_manual_require_counter() returns void language plpgsql stable security definer set search_path=public as $$
begin if auth.uid() is null or not coalesce(dtf_is_counter(),false) then raise exception 'غير مسموح'; end if; perform dtf_require_shift(); end $$;
create or replace function public.dtf_require_shift() returns void language plpgsql stable security definer set search_path=public as $$
begin if dtf_my_role()::text in ('manager','designer','printer','counter','presser') and dtf_open_shift(auth.uid()) is null then raise exception 'سجّل دخولك بالرمز السري أولاً'; end if; end $$;
create or replace function public.dtf_manual_phone(p text) returns text language sql immutable set search_path=public as $$
 select case when length(n)=12 and left(n,3)='213' then '0'||substr(n,4) when length(n)=14 and left(n,5)='00213' then '0'||substr(n,6) else n end from (select regexp_replace(coalesce(p,''),'[^0-9]','','g') n) x $$;
create or replace function public.dtf_counter_search_clients(p_query text) returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if not coalesce(dtf_is_counter(),false) then raise exception 'غير مسموح'; end if;
 if length(trim(coalesce(p_query,'')))<2 then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(to_jsonb(x)) from (select id,full_name,phone,client_code,credit_allowed,counter_only from dtf_profiles
 where role='client' and active and (full_name ilike '%'||trim(p_query)||'%' or phone ilike '%'||trim(p_query)||'%' or client_code=trim(p_query) or (length(dtf_manual_phone(p_query))>=5 and dtf_manual_phone(phone) like '%'||dtf_manual_phone(p_query)||'%')) order by full_name limit 30)x),'[]');
end $$;
create or replace function public.dtf_counter_create_client(p_name text,p_phone text) returns jsonb language plpgsql security definer set search_path=public as $$
declare p dtf_profiles; n text:=dtf_manual_phone(p_phone);
begin
 perform dtf_manual_require_counter();
 if length(trim(coalesce(p_name,''))) not between 2 and 120 or n !~ '^0[0-9]{9}$' then raise exception 'الاسم أو الهاتف غير صحيح'; end if;
 perform pg_advisory_xact_lock(hashtextextended('dtf-counter-phone:'||n,0));
 if exists(select 1 from dtf_profiles where role='client' and dtf_manual_phone(phone)=n) then raise exception 'هذا الهاتف موجود، اختر الزبون من البحث'; end if;
 insert into dtf_profiles(id,role,full_name,phone,counter_only) values(gen_random_uuid(),'client',trim(p_name),n,true) returning * into p;
 return jsonb_build_object('id',p.id,'full_name',p.full_name,'phone',p.phone,'client_code',p.client_code,'credit_allowed',false,'counter_only',true);
end $$;
create or replace function public.dtf_manual_begin(p_client uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare d uuid;
begin perform dtf_manual_require_counter();
 if not exists(select 1 from dtf_profiles where id=p_client and role='client' and active) then raise exception 'زبون غير صالح'; end if;
 insert into dtf_manual_drafts(created_by,client_id) values(auth.uid(),p_client) returning id into d; return d;
end $$;
create or replace function public.dtf_manual_can_upload(p_draft uuid) returns boolean language sql stable security definer set search_path=public as $$
 select coalesce(dtf_is_counter(),false) and exists(select 1 from dtf_manual_drafts where id=p_draft and created_by=auth.uid() and committed_at is null and created_at>now()-interval '1 day') $$;
-- Le Worker R2 seul enregistre un objet réellement terminé. Pas d'écriture directe depuis le client.
create or replace function public.dtf_manual_register_file(p_actor uuid,p_draft uuid,p_key text,p_name text,p_size bigint) returns void language plpgsql security definer set search_path=public as $$
declare d dtf_manual_drafts;
begin
 select * into d from dtf_manual_drafts where id=p_draft for update;
 if d.id is null or d.created_by<>p_actor or d.committed_at is not null or d.created_at<now()-interval '1 day' or p_key not like p_actor::text||'/'||p_draft::text||'/%' then raise exception 'ملف غير صالح'; end if;
 if not exists(select 1 from dtf_profiles where id=p_actor and active and role::text in ('admin','manager','counter')) then raise exception 'غير مسموح'; end if;
 insert into dtf_manual_files(key,draft_id,file_name,file_size) values(p_key,p_draft,left(p_name,200),p_size) on conflict(key) do nothing;
end $$;
create or replace function public.dtf_manual_catalog(p_service text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if not coalesce(dtf_is_counter(),false) then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'service_id',p.service_id,'active',p.active,'variants',
 coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'color',v.color,'stock',v.stock,'low_stock',v.low_stock,'sale_price',v.sale_price,'active',v.active,'purchase_price',case when dtf_my_role()='admin' then v.purchase_price else null end) order by v.label) from dtf_product_variants v where v.product_id=p.id and (v.active or dtf_my_role()='admin')),'[]'::jsonb))
 order by p.name) from dtf_products p where (p_service is null or p.service_id=p_service) and (p.active or dtf_my_role()='admin')),'[]'::jsonb);
end $$;
create or replace function public.dtf_product_save(p_id uuid,p_service text,p_name text,p_active boolean) returns uuid language plpgsql security definer set search_path=public as $$
declare k uuid;
begin if dtf_my_role() is distinct from 'admin' then raise exception 'خاص بالمدير'; end if;
 if p_id is null then insert into dtf_products(service_id,name,active) values(p_service,trim(p_name),p_active) returning id into k;
 else update dtf_products set name=trim(p_name),active=p_active where id=p_id and service_id=p_service returning id into k; end if;
 if k is null then raise exception 'منتج غير موجود'; end if; return k;
end $$;
create or replace function public.dtf_variant_save(p_id uuid,p_product uuid,p_label text,p_color text,p_purchase numeric,p_sale numeric,p_low integer,p_active boolean) returns uuid language plpgsql security definer set search_path=public as $$
declare k uuid;
begin if dtf_my_role() is distinct from 'admin' then raise exception 'خاص بالمدير'; end if;
 if p_id is null then insert into dtf_product_variants(product_id,label,color,purchase_price,sale_price,low_stock,active) values(p_product,trim(p_label),nullif(trim(p_color),''),p_purchase,p_sale,p_low,p_active) returning id into k;
 else update dtf_product_variants set label=trim(p_label),color=nullif(trim(p_color),''),purchase_price=p_purchase,sale_price=p_sale,low_stock=p_low,active=p_active where id=p_id and product_id=p_product returning id into k; end if;
 if k is null then raise exception 'نوع غير موجود'; end if; return k;
end $$;
create or replace function public.dtf_product_stock_in(p_variant uuid,p_qty integer,p_unit_cost numeric,p_note text default null) returns void language plpgsql security definer set search_path=public as $$
begin if dtf_my_role() is distinct from 'admin' then raise exception 'خاص بالمدير'; end if;
 if p_qty is null or p_qty<=0 or p_unit_cost is null or p_unit_cost<0 then raise exception 'كمية أو سعر غير صحيح'; end if;
 update dtf_product_variants set stock=stock+p_qty,purchase_price=p_unit_cost where id=p_variant;
 if not found then raise exception 'نوع غير موجود'; end if;
 insert into dtf_stock_moves(variant_id,kind,qty,unit_cost,actor_id,note) values(p_variant,'purchase',p_qty,p_unit_cost,auth.uid(),p_note);
end $$;
create or replace function public.dtf_product_stock_history(p_variant uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
begin if dtf_my_role() is distinct from 'admin' then raise exception 'خاص بالمدير'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x)) from (select * from dtf_stock_moves where variant_id=p_variant order by id desc limit 200)x),'[]');
end $$;
-- Carte existante enrichie, y compris pour le scan avant la fin de la production.
alter function public.dtf_counter_card(uuid) rename to dtf_counter_card_base_046;
create function public.dtf_counter_card(p_order uuid) returns jsonb language sql stable security definer set search_path=public as $$
 select dtf_counter_card_base_046(p_order)||jsonb_build_object('order_source',o.order_source,'order_type',o.order_type,'promised_at',o.promised_at,'deposit',o.deposit,
 'press_qty_done',o.press_qty_done,'press_qty_total',o.press_qty_total,'items',coalesce((select jsonb_agg(to_jsonb(i)-'purchase_price' order by i.id) from dtf_order_items i where i.order_id=o.id),'[]'))
 from dtf_orders o where o.id=p_order $$;
-- Actualiser les fonctions SQL/PLpgSQL dépendantes si elles référencent le nom historique.
create or replace function public.dtf_manual_commit(p_draft uuid,p_service text,p_length_cm numeric,p_override numeric,p_paid numeric,p_method text,p_items jsonb,p_promised timestamptz,p_needs_design boolean,p_note text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare d dtf_manual_drafts; c dtf_profiles; o dtf_orders; v dtf_product_variants; prod dtf_products; i jsonb; pr record; itemid uuid; n integer; a numeric; ip numeric; pp numeric; total numeric:=0; qty integer:=0; products boolean:=p_items is not null; price numeric; machine uuid; des uuid; prev integer;
begin
 perform dtf_manual_require_counter();
 select * into d from dtf_manual_drafts where id=p_draft and created_by=auth.uid() for update;
 if d.id is null then raise exception 'مسودة غير موجودة'; end if;
 if d.committed_at is not null then return dtf_counter_card(d.id); end if;
 if d.created_at<now()-interval '1 day' then raise exception 'انتهت صلاحية المسودة'; end if;
 select * into c from dtf_profiles where id=d.client_id and role='client' and active;
 if c.id is null then raise exception 'زبون غير صالح'; end if;
 if not exists(select 1 from dtf_services where id=p_service and active) then raise exception 'خدمة غير متوفرة'; end if;
 if not exists(select 1 from dtf_manual_files where draft_id=d.id) then raise exception 'ارفع الملفات أولاً'; end if;
 if p_paid is null or p_paid<0 or p_paid<>round(p_paid,2) or p_method not in ('cash','transfer','other') then raise exception 'دفع غير صحيح'; end if;
 if p_length_cm is null or p_length_cm<=0 or p_length_cm>10000000 then raise exception 'الطول غير صحيح'; end if;
 select * into pr from dtf_price(p_length_cm,c.id,p_service);
 select id into machine from dtf_machines where active and service_id=p_service and status::text not in ('down','maintenance') and assigned_operator_id is not null order by id limit 1;
 if machine is null then raise exception 'لا توجد آلة متاحة لهذه الخدمة'; end if;
 if products then
   if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 100 or p_promised is null or p_promised<=now() then raise exception 'حدد المنتجات وتاريخ الاستلام'; end if;
   -- verrouillage déterministe des variantes, même lorsque plusieurs comptoirs valident en parallèle
   perform 1 from dtf_product_variants where id in (select (j->>'variant_id')::uuid from jsonb_array_elements(p_items) j) order by id for update;
   for i in select value from jsonb_array_elements(p_items) loop
     select * into v from dtf_product_variants where id=(i->>'variant_id')::uuid and active;
     select * into prod from dtf_products where id=v.product_id and active and service_id=p_service;
     n:=(i->>'quantity')::integer; ip:=(i->>'print_price')::numeric; pp:=(i->>'press_price')::numeric;
     if prod.id is null or n is null or n not between 1 and 100000 or ip is null or pp is null or ip<0 or pp<0 or ip<>round(ip,2) or pp<>round(pp,2) or coalesce(i->>'origin','') not in ('workshop','customer') then raise exception 'سطر غير صالح'; end if;
     a:=case when i->>'origin'='workshop' then v.sale_price else 0 end;
     total:=total+n*(a+ip+pp); qty:=qty+n;
   end loop;
   price:=total;
   if p_needs_design then select id into des from dtf_profiles where active and role='designer' order by id limit 1; if des is null then raise exception 'لا يوجد مصمم'; end if; end if;
 else
   price:=coalesce(p_override,pr.print_amount);
   if price<0 or price<>round(price,2) then raise exception 'السعر غير صحيح'; end if;
   if p_paid<price and not c.credit_allowed then raise exception 'الزبون غير مسموح له بالدين'; end if;
 end if;
 if p_paid>price then raise exception 'المبلغ أكبر من الإجمالي'; end if;
 insert into dtf_orders(id,client_id,status,estimated_length_cm,final_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,delivery_fee,client_note,order_kind,service_id,machine_id,designer_id,pickup_code,order_source,order_type,promised_at,deposit,needs_design,press_qty_total,price_locked,created_by,request_id,amount_paid)
 values(d.id,c.id,case when products and p_needs_design then 'in_design'::dtf_order_status else 'ready_to_print'::dtf_order_status end,p_length_cm,case when not(products and p_needs_design) then p_length_cm end,pr.price_per_meter,pr.billed_meters,price,'pickup',0,p_note,case when products and p_needs_design then 'design' else 'ready' end,p_service,machine,des,dtf_new_pickup_code(),'counter',case when products then 'products' else 'print' end,p_promised,p_paid,products and coalesce(p_needs_design,false),qty,true,auth.uid(),d.id,p_paid) returning * into o;
 if products then
   for i in select value from jsonb_array_elements(p_items) loop
     select * into v from dtf_product_variants where id=(i->>'variant_id')::uuid;
     select * into prod from dtf_products where id=v.product_id;
     n:=(i->>'quantity')::integer; ip:=(i->>'print_price')::numeric; pp:=(i->>'press_price')::numeric;
     a:=case when i->>'origin'='workshop' then v.sale_price else 0 end;
     insert into dtf_order_items(order_id,variant_id,product_name,variant_name,origin,quantity,article_price,print_price,press_price,purchase_price,customer_received)
     values(o.id,v.id,prod.name,concat_ws(' · ',v.label,nullif(v.color,'')),i->>'origin',n,a,ip,pp,case when i->>'origin'='workshop' then v.purchase_price else 0 end,case when i->>'origin'='customer' then n else 0 end) returning id into itemid;
     if i->>'origin'='workshop' then
       update dtf_product_variants set stock=stock-n where id=v.id and stock>=n returning stock into prev;
       if not found then raise exception 'المخزون غير كافٍ: %',prod.name; end if;
       insert into dtf_stock_moves(variant_id,order_item_id,kind,qty,unit_cost,actor_id) values(v.id,itemid,'sale',-n,v.purchase_price,auth.uid());
       if v.stock>v.low_stock and prev<=v.low_stock then insert into dtf_notifications(user_id,order_id,title,body) select id,o.id,'المخزون منخفض',prod.name||' · '||v.label||' : '||prev from dtf_profiles where active and role::text in ('admin','manager'); end if;
     end if;
   end loop;
 end if;
 -- Dimensions techniques provisoires pour les fichiers prêts; le métrage réel reste celui de la commande.
 insert into dtf_order_images(order_id,storage_path,width_cm,height_cm,quantity,storage,file_name,file_size)
 select o.id,key,1,1,1,'r2',file_name,file_size from dtf_manual_files where draft_id=d.id;
 if p_paid>0 then insert into dtf_payments(order_id,amount,method,note,received_by) values(o.id,p_paid,p_method,'عربون / دفع أولي',auth.uid()); end if;
 update dtf_manual_drafts set committed_at=now() where id=d.id;
 return dtf_counter_card(o.id);
end $$;
create or replace function public.dtf_counter_create_print_order(p_draft uuid,p_service text,p_length_cm numeric,p_override numeric,p_paid numeric,p_method text default 'cash',p_note text default null) returns jsonb language sql security definer set search_path=public as $$
 select dtf_manual_commit(p_draft,p_service,p_length_cm,p_override,p_paid,p_method,null,null,false,p_note) $$;
create or replace function public.dtf_counter_create_product_order(p_draft uuid,p_service text,p_length_cm numeric,p_items jsonb,p_promised timestamptz,p_needs_design boolean,p_paid numeric,p_method text default 'cash',p_note text default null) returns jsonb language sql security definer set search_path=public as $$
 select dtf_manual_commit(p_draft,p_service,p_length_cm,null,p_paid,p_method,coalesce(p_items,'[]'::jsonb),p_promised,coalesce(p_needs_design,false),p_note) $$;
-- Garde métier indépendante de PrintExp : ne modifie ni lecture, ni liens, ni collecteur.
create or replace function public.dtf_manual_order_guard() returns trigger language plpgsql set search_path=public as $$
begin
 if old.order_source<>'counter' then return new; end if;
 if old.price_locked then new.print_amount:=old.print_amount;new.price_per_meter:=old.price_per_meter;new.price_locked:=true; end if;
 if new.status='delivered' and old.status<>'delivered' then
   if old.status<>'ready_pickup' or new.amount_paid is distinct from old.amount_paid then raise exception 'استعمل تسليم الكونتوار بعد تسجيل الدفعات'; end if;
   if old.print_amount>old.amount_paid and not exists(select 1 from dtf_profiles where id=old.client_id and credit_allowed) then raise exception 'الزبون غير مسموح له بالدين'; end if;
 end if;
 if old.order_type='products' and new.status='ready_pickup' and new.press_qty_done<new.press_qty_total then
   if old.status='printing' then new.status:='printed'; else raise exception 'الضغط غير مكتمل'; end if;
 end if;
 if old.order_type='products' and new.status='delivered' and (old.status<>'ready_pickup' or new.press_qty_done<>new.press_qty_total) then raise exception 'الطلبية غير جاهزة'; end if;
 if new.status='cancelled' and old.status<>'cancelled' and not coalesce(current_setting('dtf.manual_cancel',true)='yes',false) then raise exception 'استعمل إلغاء الطلبية اليدوية'; end if;
 return new;
end $$;
create trigger dtf_manual_order_guard before update on public.dtf_orders for each row execute function public.dtf_manual_order_guard();
create or replace function public.dtf_press_queue() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin if not coalesce(dtf_my_role()::text in ('presser','admin','manager'),false) then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'code',o.code,'service_id',o.service_id,'promised_at',o.promised_at,'press_qty_done',o.press_qty_done,'press_qty_total',o.press_qty_total,'items',(select jsonb_agg(jsonb_build_object('product_name',i.product_name,'variant_name',i.variant_name,'quantity',i.quantity,'origin',i.origin)) from dtf_order_items i where i.order_id=o.id)) order by o.promised_at) from dtf_orders o where o.order_type='products' and o.status='printed' and o.press_released_at is not null and o.press_qty_done<o.press_qty_total),'[]');
end $$;
create or replace function public.dtf_press_done(p_order uuid,p_qty integer,p_request uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare o dtf_orders;
begin if not coalesce(dtf_my_role()::text in ('presser','admin','manager'),false) then raise exception 'غير مسموح'; end if; perform dtf_require_shift();
 select * into o from dtf_orders where id=p_order for update;
 if exists(select 1 from dtf_press_events where request_id=p_request and order_id=p_order and actor_id=auth.uid()) then return jsonb_build_object('id',o.id,'press_qty_done',o.press_qty_done,'status',o.status); end if;
 if o.id is null or o.order_type<>'products' or o.status<>'printed' or o.press_released_at is null or p_qty is null or p_qty<=0 or p_qty>o.press_qty_total-o.press_qty_done then raise exception 'عدد القطع غير صحيح'; end if;
 insert into dtf_press_events(order_id,actor_id,qty,request_id) values(p_order,auth.uid(),p_qty,p_request);
 update dtf_orders set press_qty_done=press_qty_done+p_qty,status=case when press_qty_done+p_qty=press_qty_total then 'ready_pickup'::dtf_order_status else status end where id=p_order returning * into o;
 return jsonb_build_object('id',o.id,'press_qty_done',o.press_qty_done,'status',o.status);
end $$;
-- Annulation automatique uniquement avant production et sans encaissement; le retour physique / remboursement exige un traitement dédié.
create or replace function public.dtf_counter_cancel_order(p_order uuid) returns void language plpgsql security definer set search_path=public as $$
declare o dtf_orders; i dtf_order_items;
begin perform dtf_manual_require_counter(); select * into o from dtf_orders where id=p_order for update;
 if o.id is null or o.order_source<>'counter' then raise exception 'طلبية غير موجودة'; end if;
 if o.status='cancelled' then return; end if;
 if o.status not in ('new','in_design','ready_to_print') or o.amount_paid>0 or o.print_started_at is not null then raise exception 'الإلغاء يتطلب مراجعة المدير وإرجاع المبلغ والسلع'; end if;
 perform 1 from dtf_product_variants where id in(select variant_id from dtf_order_items where order_id=o.id) order by id for update;
 for i in select * from dtf_order_items where order_id=o.id and origin='workshop' loop
  insert into dtf_stock_moves(variant_id,order_item_id,kind,qty,unit_cost,actor_id) values(i.variant_id,i.id,'return',i.quantity,i.purchase_price,auth.uid());
  update dtf_product_variants set stock=stock+i.quantity where id=i.variant_id;
 end loop;
 perform set_config('dtf.manual_cancel','yes',true);
 update dtf_orders set status='cancelled' where id=o.id;
 perform set_config('dtf.manual_cancel','no',true);
end $$;
-- Confirmation de restitution des articles client avant remise.
create or replace function public.dtf_counter_confirm_return(p_order uuid,p_items jsonb) returns void language plpgsql security definer set search_path=public as $$
declare o dtf_orders; j jsonb;
begin perform dtf_manual_require_counter(); select * into o from dtf_orders where id=p_order for update;
 if o.id is null or o.order_type<>'products' or o.status not in ('ready_pickup','cancelled') then raise exception 'طلبية غير جاهزة'; end if;
 for j in select value from jsonb_array_elements(p_items) loop
 update dtf_order_items set customer_returned=(j->>'quantity')::integer where id=(j->>'id')::uuid and order_id=p_order and origin='customer' and (j->>'quantity')::integer between customer_returned and customer_received;
 if not found then raise exception 'كمية الإرجاع غير صحيحة'; end if; end loop;
end $$;
create or replace function public.dtf_manual_return_guard() returns trigger language plpgsql set search_path=public as $$
begin if old.order_type='products' and new.status='delivered' and old.status<>'delivered' and exists(select 1 from dtf_order_items where order_id=old.id and customer_returned<customer_received) then raise exception 'أكد إرجاع سلع الزبون'; end if;return new;end $$;
create trigger dtf_manual_return_guard before update of status on public.dtf_orders for each row execute function public.dtf_manual_return_guard();
create or replace function public.dtf_orders_due_soon() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin if not coalesce(dtf_is_counter(),false) then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'code',code,'status',status,'promised_at',promised_at,'late',promised_at<now()) order by promised_at) from dtf_orders where order_type='products' and status not in ('ready_pickup','delivered','cancelled','rejected') and promised_at<now()+interval '1 day'),'[]');
end $$;
create or replace function public.dtf_manual_notify_due() returns void language plpgsql security definer set search_path=public as $$
declare o record; k text;
begin for o in select id,code,promised_at from dtf_orders where order_type='products' and status not in ('ready_pickup','delivered','cancelled','rejected') and promised_at<now()+interval '1 day' loop
 k:=case when o.promised_at<now() then 'late' else 'soon' end;
 insert into dtf_order_due_alerts(order_id,kind) values(o.id,k) on conflict do nothing;
 if found then insert into dtf_notifications(user_id,order_id,title,body) select id,o.id,case when k='late' then 'طلبية متأخرة' else 'موعد التسليم قريب' end,'MD'||o.code from dtf_profiles where active and role::text in ('admin','manager','counter'); end if;
 end loop;end $$;
-- Interdire les fonctions internes; permissions API explicitement limitées.
do $$ declare f record; begin
 for f in select oid::regprocedure as sig,proname from pg_proc where pronamespace='public'::regnamespace and (proname like 'dtf_manual_%' or proname in ('dtf_profile_identity_guard','dtf_counter_card','dtf_counter_card_base_046','dtf_counter_search_clients','dtf_counter_create_client','dtf_counter_create_print_order','dtf_counter_create_product_order','dtf_counter_cancel_order','dtf_counter_confirm_return','dtf_product_save','dtf_variant_save','dtf_product_stock_in','dtf_product_stock_history','dtf_press_queue','dtf_press_done','dtf_orders_due_soon')) loop
 execute format('revoke all on function %s from public,anon,authenticated',f.sig);
 if f.proname in ('dtf_manual_begin','dtf_manual_can_upload','dtf_manual_catalog','dtf_counter_search_clients','dtf_counter_create_client','dtf_counter_create_print_order','dtf_counter_create_product_order','dtf_counter_cancel_order','dtf_counter_confirm_return','dtf_product_save','dtf_variant_save','dtf_product_stock_in','dtf_product_stock_history','dtf_press_queue','dtf_press_done','dtf_orders_due_soon') then execute format('grant execute on function %s to authenticated',f.sig); end if;
 if f.proname in ('dtf_manual_register_file','dtf_manual_notify_due','dtf_counter_card') then execute format('grant execute on function %s to service_role',f.sig); end if;
 end loop;
end $$;

-- Ne pas rapatrier/supprimer les originaux R2 des produits avant la fin du design.
-- Les commandes historiques ne changent pas de comportement.
do $$ declare s text; a text:='and (y.relay_claimed_at is null'; b text:='and not exists (select 1 from dtf_orders mo where mo.id=y.order_id and mo.order_source=''counter'' and mo.needs_design and mo.status in (''new'',''in_design'')) and (y.relay_claimed_at is null'; begin
 select pg_get_functiondef('public.dtf_relay_claim(text)'::regprocedure) into s;
 if position(b in s)=0 then if position(a in s)=0 then raise exception 'dtf_relay_claim: ancre introuvable'; end if; execute replace(s,a,b); end if;
end $$;
-- Le compteur de capacité inclut les fichiers déjà terminés mais encore en brouillon.
create or replace function public.dtf_r2_can_accept(p_size bigint) returns boolean language sql stable security definer set search_path=public as $$
 select p_size>0 and coalesce((select sum(coalesce(file_size,0)) from dtf_order_images where storage='r2' and r2_deleted_at is null),0)
 +coalesce((select sum(f.file_size) from dtf_manual_files f join dtf_manual_drafts d on d.id=f.draft_id where d.committed_at is null),0)
 +p_size<=9::bigint*1024*1024*1024 $$;

-- PrintExp ne garantit pas que toutes les passes d'une commande multi-fichiers sont terminées.
-- Confirmation métier par le responsable ou l'imprimeur, sans modifier le collecteur.
create or replace function public.dtf_manual_pending_prints() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin if not coalesce(dtf_my_role()::text in ('admin','manager','printer'),false) then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'code',o.code) order by o.created_at) from dtf_orders o where o.order_type='products' and o.status='printed' and o.press_released_at is null and (dtf_is_staff_admin() or o.printer_id=auth.uid())),'[]');
end $$;
create or replace function public.dtf_manual_confirm_print(p_order uuid) returns void language plpgsql security definer set search_path=public as $$
declare o dtf_orders;
begin if not coalesce(dtf_my_role()::text in ('admin','manager','printer'),false) then raise exception 'غير مسموح'; end if;perform dtf_require_shift();
 select * into o from dtf_orders where id=p_order for update;
 if o.id is null or o.order_type<>'products' or o.status<>'printed' or not (dtf_is_staff_admin() or coalesce(o.printer_id=auth.uid(),false)) then raise exception 'الطلبية غير متاحة'; end if;
 if o.press_released_at is null then update dtf_orders set press_released_at=now() where id=o.id;insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) values(o.id,auth.uid(),o.status,o.status,'تم التأكد من اكتمال كل ملفات الطباعة');end if;
end $$;
revoke all on function public.dtf_manual_pending_prints(),public.dtf_manual_confirm_print(uuid) from public,anon,authenticated;
grant execute on function public.dtf_manual_pending_prints(),public.dtf_manual_confirm_print(uuid) to authenticated;
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
   execute 'select cron.schedule(''dtf-manual-due'', ''*/15 * * * *'', ''select public.dtf_manual_notify_due()'')';
 else raise notice 'pg_cron non disponible : planifier dtf_manual_notify_due avant production'; end if;
end $$;

-- Enregistrement d'un fichier de comptoir avec le jeton de l'utilisateur (le Worker n'a pas de clé service).
create or replace function public.dtf_manual_register_file_mine(p_draft uuid, p_key text, p_name text, p_size bigint)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then raise exception 'غير مسموح'; end if;
  if p_size is null or p_size <= 0 or p_size > 2147483648 then raise exception 'حجم غير صالح'; end if;
  perform dtf_manual_register_file(auth.uid(), p_draft, p_key, p_name, p_size);
end $$;
revoke all on function public.dtf_manual_register_file_mine(uuid, text, text, bigint) from public, anon;
grant execute on function public.dtf_manual_register_file_mine(uuid, text, text, bigint) to authenticated;

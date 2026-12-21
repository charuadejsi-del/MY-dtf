\set ON_ERROR_STOP on
begin;
create role anon;create role authenticated;
create schema auth;create schema storage;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.dtf_profiles(id uuid primary key,role text,active boolean,full_name text,client_code text);
create function public.dtf_my_role() returns text language sql stable security definer set search_path='' as $$select role from public.dtf_profiles where id=auth.uid() and active$$;
create table public.dtf_services(id text primary key,active boolean);
create table public.dtf_products(id uuid primary key,name text,service_id text,active boolean);
create table public.dtf_product_variants(id uuid primary key,product_id uuid,label text,color text,active boolean,stock integer,sale_price numeric);
create table public.dtf_orders(id uuid primary key,code bigint,client_id uuid,service_id text,order_type text,status text,print_amount numeric,delivery_fee numeric,designer_id uuid,printer_id uuid,machine_id uuid,press_qty_total integer);
create table public.dtf_machines(id uuid primary key,active boolean,assigned_operator_id uuid);
create table public.dtf_order_items(id uuid primary key,order_id uuid,variant_id uuid,origin text,quantity integer);
create table public.dtf_notifications(user_id uuid,order_id uuid,title text,body text);
create table storage.objects(bucket_id text,name text);
grant usage on schema public,auth to authenticated;
insert into public.dtf_profiles values
 ('00000000-0000-0000-0000-000000000001','client',true,'Client','1'),
 ('00000000-0000-0000-0000-000000000002','admin',true,'Admin','2'),
 ('00000000-0000-0000-0000-000000000003','designer',true,'Designer','3'),
 ('00000000-0000-0000-0000-000000000004','client',true,'Other','4');
insert into public.dtf_services values('dtf',true);
insert into public.dtf_products values('00000000-0000-0000-0000-000000000010','T-shirt','dtf',true);
insert into public.dtf_product_variants values('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000010','L','Black',true,10,500);
\ir ../055_client_shop.sql
\ir ../057_quote_link_integrity.sql
\ir ../073_nexus_custom_studio.sql
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare req uuid:=gen_random_uuid();p text;ds jsonb:='[]';payload jsonb;z text;
begin
 for z in select unnest(array['back','heart','right_sleeve','left_sleeve']) loop
  p:=auth.uid()::text||'/quotes/'||req::text||'/'||gen_random_uuid()||'.png';
  insert into storage.objects values('dtf-images',p);
  ds:=ds||jsonb_build_array(jsonb_build_object('path',p,'zone',z,'name',z||'.png','width_cm',10,'height_cm',12));
 end loop;
 payload:=jsonb_build_array(jsonb_build_object('variant_id','00000000-0000-0000-0000-000000000011','quantity',2,'origin','workshop','placement','other','design','ready','designs',ds));
 assert public.dtf_client_quote_request_v2(req,payload,'test')=req;
 assert public.dtf_client_quote_request_v2(req,payload,'test')=req;
 assert (select jsonb_array_length(items->0->'designs') from public.dtf_client_quotes where dtf_client_quotes.id=req)=4;
 assert (select stock from public.dtf_product_variants)=10;
 begin perform public.dtf_client_quote_request_v2(req,payload,'changed');raise exception 'FAIL changed replay';exception when others then if sqlerrm='FAIL changed replay' then raise;end if;end;
 perform set_config('test.quote',req::text,true);
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$
declare q uuid:=current_setting('test.quote')::uuid;o uuid:=gen_random_uuid();
begin
 update public.dtf_client_quotes set state='accepted',amount=1500 where id=q;
 insert into public.dtf_orders values(o,100,'00000000-0000-0000-0000-000000000001','dtf','products','new',1500,0,null,null,null,2);
 insert into public.dtf_order_items values(gen_random_uuid(),o,'00000000-0000-0000-0000-000000000011','workshop',2);
 perform public.dtf_staff_quote_link(q,100);
 assert jsonb_array_length(public.dtf_order_custom_designs(o)->0->'designs')=4;
 perform set_config('test.order',o::text,true);
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$begin begin perform public.dtf_order_custom_designs(current_setting('test.order')::uuid);raise exception 'FAIL unassigned designer';exception when insufficient_privilege then null;end;end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $$begin begin perform public.dtf_order_custom_designs(current_setting('test.order')::uuid);raise exception 'FAIL other customer';exception when insufficient_privilege then null;end;end$$;
rollback;

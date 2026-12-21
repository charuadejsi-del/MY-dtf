\set ON_ERROR_STOP on
begin;
\ir manual_fixture.sql
alter type dtf_role add value 'presser';
commit;
begin;
alter table dtf_orders add column order_source text default 'app',add column order_type text default 'print',add column press_qty_done int not null default 0,add column press_qty_total int not null default 0,add column press_released_at timestamptz,add column press_received_at timestamptz,add column press_received_by uuid,add column slip_due_at timestamptz,add column promised_at timestamptz,add column deposit numeric;
alter table dtf_order_images add column press_dummy int;
create table dtf_manual_drafts(id uuid primary key,created_by uuid,committed_at timestamptz);
create table dtf_order_items(id uuid primary key default gen_random_uuid(),order_id uuid,product_name text,variant_name text,quantity int,origin text,press_done int,press_required boolean,purchase_price numeric);
create table dtf_press_events(order_id uuid,created_at timestamptz);
create or replace function dtf_my_role()returns dtf_role language sql stable security definer set search_path to public as $$select role from dtf_profiles where id=auth.uid() and active$$;
create or replace function dtf_is_counter()returns boolean language sql stable security definer set search_path to public as $$select coalesce(dtf_my_role() in ('admin','manager','counter'),false)$$;
create function dtf_manual_require_counter()returns void language plpgsql security definer set search_path to public as $$begin if not dtf_is_counter() then raise exception 'denied';end if;end$$;
create function dtf_counter_card_base_046(uuid)returns jsonb language sql as $$select jsonb_build_object('id',id,'code',code,'status',status) from public.dtf_orders where id=$1$$;
create function dtf_counter_create_product_order(p_draft uuid,p_service text,p_length_cm numeric,p_items jsonb,p_promised timestamptz,p_needs_design boolean,p_paid numeric,p_method text,p_note text)returns jsonb language plpgsql security definer set search_path to public as $$begin return '{}'::jsonb;end$$;
create function dtf_can_see_order(uuid)returns boolean language sql as $$select true$$;
create schema nexus_group_private;create function nexus_group_private.group_id(uuid)returns uuid language sql as $$select null::uuid$$;
create function dtf_work_orders() returns table(id uuid) language sql as $$select id from public.dtf_orders$$;
create function dtf_confirmation_info(uuid) returns jsonb language sql as $$select '{}'::jsonb$$;
\ir ../079_casiers.sql
insert into auth.users values('00000000-0000-0000-0000-000000000005'),('00000000-0000-0000-0000-000000000006');
insert into dtf_profiles(id,role,full_name,phone) values('00000000-0000-0000-0000-000000000005','client','Client','-'),('00000000-0000-0000-0000-000000000006','presser','Presser','-');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare a uuid;b uuid;c uuid;j jsonb;
begin
 assert (select count(*)=160 and count(distinct code)=160 from dtf_bins);
 insert into dtf_orders(client_id,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,order_source,order_type,bins_required,press_qty_total) values('00000000-0000-0000-0000-000000000005',0,0,0,100,'pickup','counter','products',true,2) returning id into a;
 insert into dtf_orders(client_id,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,order_source,order_type,bins_required) values('00000000-0000-0000-0000-000000000005',0,0,0,100,'pickup','counter','products',true) returning id into b;
 insert into dtf_orders(client_id,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode) values('00000000-0000-0000-0000-000000000005',0,0,0,100,'pickup') returning id into c;
 j:=dtf_bin_assign_red(a,'٢١');assert j->'red'='[21]'::jsonb;
 begin perform dtf_bin_assign_red(b,'R21');raise exception 'FAIL occupied';exception when others then if sqlerrm='FAIL occupied' then raise;end if;end;
 begin perform dtf_bin_assign_red(b,'DGBOX:G:20');raise exception 'FAIL wrong color';exception when others then if sqlerrm='FAIL wrong color' then raise;end if;end;
 begin perform dtf_bin_assign_red(c,'R22');raise exception 'FAIL app';exception when others then if sqlerrm='FAIL app' then raise;end if;end;
 perform dtf_bin_assign_red(b,'R22');
 update dtf_orders set status='ready_pickup',press_qty_done=2,press_released_at=now() where id=a;assert (select status='printed' from dtf_orders where id=a);
 begin perform dtf_bin_put_green(a,'R20');raise exception 'FAIL wrong green';exception when others then if sqlerrm='FAIL wrong green' then raise;end if;end;
 j:=dtf_bins_put_green(a,array['DGBOX:G:20','G19']);assert j->'green'='[19,20]'::jsonb and j->'red'='[]'::jsonb;
 assert (select status='ready_pickup' from dtf_orders where id=a);
 assert dtf_counter_card(a)->'bins'->'green'='[19,20]'::jsonb;
 update dtf_orders set status='delivered' where id=a;assert (select count(*)=0 from dtf_bin_assignments where order_id=a and released_at is null);
 update dtf_orders set status='cancelled' where id=b;assert (select count(*)=0 from dtf_bin_assignments where order_id=b and released_at is null);
 perform set_config('test.order',a::text,true);
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $$begin begin perform dtf_bins_board();raise exception 'FAIL client';exception when insufficient_privilege then null;end;end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$begin begin perform dtf_bin_put_green(current_setting('test.order')::uuid,'G20');raise exception 'FAIL designer';exception when insufficient_privilege then null;end;end$$;
rollback;

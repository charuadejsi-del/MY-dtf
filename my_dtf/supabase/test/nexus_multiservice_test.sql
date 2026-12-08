\set ON_ERROR_STOP on
begin;
\ir manual_fixture.sql
alter table dtf_orders add column pickup_destination text,add column slip_due_at timestamptz,add column press_released_at timestamptz,add column order_type text default 'print';
create or replace function public.dtf_my_role() returns dtf_role language sql stable security definer set search_path to public as $$select role from public.dtf_profiles where id=auth.uid() and active$$;
create or replace function public.dtf_is_counter() returns boolean language sql stable security definer set search_path to public as $$select public.dtf_my_role() in ('admin','manager','counter')$$;
create function public.dtf_create_order(p_estimated_length_cm numeric,p_delivery_mode dtf_delivery_mode,p_delivery_fee numeric,p_ship_name text,p_ship_phone text,p_ship_wilaya text,p_ship_commune text,p_ship_address text,p_note text,p_kind text,p_service text) returns dtf_orders language plpgsql security definer set search_path to public as $$declare o dtf_orders;begin insert into dtf_orders(client_id,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,order_kind,service_id) values(auth.uid(),p_estimated_length_cm,100,p_estimated_length_cm/100,p_estimated_length_cm,p_delivery_mode,p_kind,p_service) returning * into o;return o;end$$;
create function public.dtf_notify_designers(uuid,text,text) returns void language plpgsql as $$begin return;end$$;
insert into dtf_services values('uv','UV DTF',true);
insert into auth.users values('00000000-0000-0000-0000-000000000005'),('00000000-0000-0000-0000-000000000006');
insert into dtf_profiles(id,role,full_name,phone) values('00000000-0000-0000-0000-000000000005','client','Client','-'),('00000000-0000-0000-0000-000000000006','client','Other','-');
\ir ../077_nexus_multiservice_pickup.sql
\ir ../078_nexus_group_scan.sql
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $$
declare req uuid:=gen_random_uuid();j jsonb;g uuid;a uuid;b uuid;lines jsonb:='[{"service":"dtf","kind":"ready","length_cm":100,"files":1},{"service":"uv","kind":"design","length_cm":200,"files":1}]';
begin
 j:=dtf_group_create(req,lines);g:=(j->>'id')::uuid;a:=(j->'orders'->0->>'id')::uuid;b:=(j->'orders'->1->>'id')::uuid;
 assert dtf_group_create(req,lines)->>'id'=g::text;
 assert dtf_group_by_code(j->>'code')->>'id'=g::text;
 perform set_config('test.code',j->>'code',true);
 assert (select count(*)=2 from dtf_orders);
 begin perform dtf_group_submit(g);raise exception 'FAIL incomplete';exception when others then if sqlerrm='FAIL incomplete' then raise;end if;end;
 begin perform dtf_submit_order(a);raise exception 'FAIL direct submit';exception when others then if sqlerrm='FAIL direct submit' then raise;end if;end;
 insert into dtf_order_images(order_id) values(a),(b);
 j:=dtf_group_submit(g);
 assert j->>'state'='submitted' and (j->>'total')::numeric=300;
 assert (select status='ready_to_print' from dtf_orders where id=a);
 perform set_config('test.group',g::text,true);perform set_config('test.a',a::text,true);perform set_config('test.b',b::text,true);
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
do $$begin begin perform dtf_group_for_order(current_setting('test.a')::uuid);raise exception 'FAIL privacy';exception when insufficient_privilege then null;end;
 begin perform dtf_group_by_code(current_setting('test.code'));raise exception 'FAIL group scan privacy';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$declare g uuid:=current_setting('test.group')::uuid;a uuid:=current_setting('test.a')::uuid;b uuid:=current_setting('test.b')::uuid;j jsonb;begin
 update dtf_orders set status='ready_pickup',pickup_code='1234567890',slip_due_at=now() where id=a;
 assert (select pickup_code is null and slip_due_at is null from dtf_orders where id=a);
 assert not dtf_printer_slip_access(a);
 begin perform dtf_group_bon(g);raise exception 'FAIL premature bon';exception when others then if sqlerrm='FAIL premature bon' then raise;end if;end;
 update dtf_orders set status='ready_pickup' where id=b;
 j:=dtf_group_bon(g);assert (j->>'ready')::boolean and j->>'bon_at' is not null;
 begin update dtf_orders set status='delivered' where id=a;raise exception 'FAIL separate delivery';exception when others then if sqlerrm='FAIL separate delivery' then raise;end if;end;
 begin perform dtf_group_deliver(g);raise exception 'FAIL unpaid';exception when others then if sqlerrm='FAIL unpaid' then raise;end if;end;
 update dtf_orders set amount_paid=print_amount where id in(a,b);
 j:=dtf_group_deliver(g);assert j->>'state'='delivered';
 assert (select count(*)=2 from dtf_orders where status='delivered');
 assert dtf_group_deliver(g)->>'state'='delivered';
 assert (select count(*)=0 from dtf_payments);
end$$;
rollback;

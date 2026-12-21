\set ON_ERROR_STOP on
begin;
\ir manual_fixture.sql
-- Mirror production's fixed search_path for role resolution from restricted RPCs.
create or replace function public.dtf_my_role() returns public.dtf_role language sql stable security definer set search_path to public as $$select role from public.dtf_profiles where id=auth.uid() and active$$;
alter table dtf_print_runs add column needs_review boolean not null default false,add column integrity_superseded_by uuid,add column integrity_dismissed_at timestamptz,add column planned_m numeric,add column deducted_m numeric,add column counted_in_stock boolean default true,add column created_at timestamptz default now(),add column ended_at timestamptz default now();
alter table dtf_orders add column slip_due_at timestamptz,add column slip_printed_at timestamptz,add column slip_machine_id uuid;
create schema nexus_station_private;
create table nexus_station_private.run_owner(run_id uuid primary key,worker_id uuid);
create or replace function dtf_industrial_machine_access(p_machine uuid) returns boolean language sql stable security definer set search_path='' as $$select coalesce(auth.uid() is not null and (public.dtf_my_role() in ('admin','manager') or (public.dtf_my_role()='printer' and exists(select 1 from public.dtf_machines where id=p_machine and active and assigned_operator_id=auth.uid()))),false)$$;
create function dtf_job_order(p_printer text,p_job text) returns uuid language sql stable as $$select id from dtf_orders where code=dtf_job_order_code(p_job)$$;
create function dtf_auto_start(p_order uuid,p_machine uuid,p_printer text,p_job text,p_auto boolean) returns boolean language plpgsql as $$begin update dtf_orders set status='printing',machine_id=p_machine where id=p_order;return found;end$$;
create function dtf_order_expected_files(p_order uuid) returns integer language sql stable security definer set search_path to public as $$select greatest(count(*)::integer,1) from public.dtf_order_images where order_id=p_order$$;
\ir ../074_nexus_production_quality.sql
\ir ../075_nexus_smart_recovery.sql
create or replace function public.dtf_printexp_counts(uuid) returns boolean language sql stable as $$select coalesce(current_setting('test.auto_stock',true),'on')<>'off'$$;
\ir ../076_nexus_recovery_queue.sql
create trigger dtf_run_order after insert on dtf_print_runs for each row execute function dtf_run_order_trg();
create trigger dtf_slip_due after insert on dtf_print_runs for each row execute function dtf_slip_due_trg();
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare o uuid; mid uuid; c bigint; a uuid; b uuid; wrong uuid; j uuid; state record; result jsonb; req uuid:=gen_random_uuid();
begin
 select id into mid from dtf_machines limit 1;
 insert into dtf_orders(client_id,status,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,service_id,machine_id,printer_id,order_kind)
 values(auth.uid(),'printing',1000,100,10,1000,'pickup','dtf',mid,'00000000-0000-0000-0000-000000000002','ready') returning id,code into o,c;
 insert into dtf_order_images(order_id) values(o);
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m,deducted_m)
 values(mid,'test','MD'||c||' A','cancelled',5,10,5) returning id into a;
 select * into state from nexus_quality_private.recovery_state(o); j:=state.job_id;
 assert state.target_m=10 and state.accepted_m=0 and state.pending=1 and not state.ready;
 assert (select status='ready_to_print' and slip_due_at is null from dtf_orders where id=o);
 perform dtf_quality_assess(a,5,'first half valid',req);
 perform dtf_quality_assess(a,5,'first half valid',req);
 select * into state from nexus_quality_private.recovery_state(o);
 assert state.remaining_m=5 and state.accepted_m=5 and state.pending=0 and not state.ready;
 result:=dtf_recovery_queue(mid);
 assert jsonb_array_length(result)=1 and (result->0->>'remaining_m')::numeric=5 and (result->0->>'other_files')::int=0;
 perform set_config('test.auto_stock','off',true);
 begin update dtf_orders set status='printing' where id=o;raise exception 'FAIL unsafe manual stock start';exception when others then if sqlerrm='FAIL unsafe manual stock start' then raise;end if;end;
 perform set_config('test.auto_stock','on',true);
 begin perform dtf_finish_printing(o);raise exception 'FAIL premature finish';exception when others then if sqlerrm='FAIL premature finish' then raise;end if;end;
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m,deducted_m)
 values(mid,'test','MD'||c||' renamed','completed',5,5,5) returning id into wrong;
 assert (select status='printing' and slip_due_at is null from dtf_orders where id=o),'short retry cannot auto close';
 select * into state from nexus_quality_private.recovery_state(o); assert state.remaining_m=5;
 perform dtf_recovery_link(j,wrong);perform dtf_recovery_link(j,wrong);
 select * into state from nexus_quality_private.recovery_state(o);assert state.pending=1 and state.remaining_m=5;
 perform dtf_quality_assess(wrong,5,'second half valid',gen_random_uuid());
 select * into state from nexus_quality_private.recovery_state(o);assert state.ready and state.remaining_m=0 and state.accepted_m=10;
 result:=dtf_quality_runs(current_date-1,current_date+1,null,null);
 assert (select count(*)=2 from jsonb_array_elements(result) x where (x->>'recovery_remaining_m')::numeric=0);
 perform dtf_finish_printing(o);
 assert (select status='ready_pickup' and slip_due_at is not null and billed_meters=10 and print_amount=1000 from dtf_orders where id=o);
 assert (select sum(deducted_m)=10 from dtf_print_runs where order_id=o);
 -- Another order: 50 centimetres means 0.5 metre, no implicit factor of 100.
 insert into dtf_orders(client_id,status,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,service_id,machine_id,printer_id,order_kind)
 values(auth.uid(),'printing',50,100,.5,50,'pickup','dtf',mid,'00000000-0000-0000-0000-000000000002','ready') returning id,code into o,c;
 insert into dtf_order_images(order_id) values(o);
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m,deducted_m)
 values(mid,'test','MD'||c||' B','cancelled',.25,.5,.25) returning id into b;
 perform dtf_quality_assess(b,.25,'first 25 cm valid',gen_random_uuid());
 select * into state from nexus_quality_private.recovery_state(o);assert state.remaining_m=.25;
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m,deducted_m)
 values(mid,'test','MD'||c||' B','completed',.25,.25,.25) returning id into b;
 perform dtf_quality_assess(b,.25,'remaining 25 cm valid',gen_random_uuid());
 select * into state from nexus_quality_private.recovery_state(o);assert state.ready and state.remaining_m=0;
 perform dtf_finish_printing(o);
 assert (select billed_meters=.5 and print_amount=50 and status='ready_pickup' from dtf_orders where id=o);
 -- A fully recovered first file must not release a second, unprinted file.
 insert into dtf_orders(client_id,status,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,service_id,machine_id,printer_id,order_kind)
 values(auth.uid(),'printing',200,100,2,200,'pickup','dtf',mid,'00000000-0000-0000-0000-000000000002','ready') returning id,code into o,c;
 insert into dtf_order_images(order_id) values(o),(o);
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m,deducted_m)
 values(mid,'test','MD'||c||' first','cancelled',1,1,1) returning id into b;
 perform dtf_quality_assess(b,1,'all first file valid',gen_random_uuid());
 assert not nexus_quality_private.order_ready(o);
 result:=dtf_recovery_queue(mid);assert (result->0->>'other_files')::int=1 and (result->0->>'remaining_m')::numeric=0;
 begin perform dtf_finish_printing(o);raise exception 'FAIL missing second file';exception when others then if sqlerrm='FAIL missing second file' then raise;end if;end;
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m,deducted_m)
 values(mid,'test','MD'||c||' second','completed',1,1,1);
 assert nexus_quality_private.order_ready(o);
 perform dtf_finish_printing(o);
 assert (select status='ready_pickup' and slip_due_at is not null from dtf_orders where id=o);
end$$;
rollback;

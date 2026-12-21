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
create function dtf_order_expected_files(p_order uuid) returns integer language sql stable as $$select greatest(count(*)::integer,1) from dtf_order_images where order_id=p_order$$;
\ir ../074_nexus_production_quality.sql
create trigger dtf_run_order after insert on dtf_print_runs for each row execute function dtf_run_order_trg();
create trigger dtf_slip_due after insert on dtf_print_runs for each row execute function dtf_slip_due_trg();
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare o uuid;mid uuid;order_code bigint;r uuid;cancelled_run uuid;rq uuid:=gen_random_uuid();single_o uuid;single_code bigint;
begin
 select id into mid from dtf_machines limit 1;
 insert into dtf_orders(client_id,status,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,service_id,machine_id,printer_id,order_kind)
 values(auth.uid(),'printing',200,100,2,200,'pickup','dtf',mid,'00000000-0000-0000-0000-000000000002','ready') returning id,dtf_orders.code into o,order_code;
 insert into dtf_order_images(order_id) values(o),(o);
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m,deducted_m) values(mid,'test','MD'||order_code||' a','completed',1,1,1) returning id into r;
 assert (select status='printing' and slip_due_at is null from dtf_orders where id=o),'first file must not finish';
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m,deducted_m) values(mid,'test','MD'||order_code||' b','cancelled',0.8,1,0.8) returning id into cancelled_run;
 assert (select status='ready_to_print' and slip_due_at is null from dtf_orders where id=o),'cancel must return to queue';
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m,deducted_m) values(mid,'test','MD'||order_code||' b','completed',1,1,1);
 assert (select status='printing' and slip_due_at is null from dtf_orders where id=o),'require physical confirmation for multi-file';
 perform dtf_finish_printing(o);
 assert (select status='ready_pickup' and slip_due_at is not null from dtf_orders where id=o),'confirmed slip';
 perform dtf_quality_assess(r,.7,'partial quality',rq);
 perform dtf_quality_assess(r,.7,'partial quality',rq);
 assert (select reported_m-accepted_m=.3 from nexus_quality_private.assessments where run_id=r);
 assert (select deducted_m=1 from dtf_print_runs where id=r),'no second deduction';
 begin perform dtf_quality_assess(r,.8,'changed',rq);raise exception 'FAIL duplicate';exception when others then if sqlerrm='FAIL duplicate' then raise;end if;end;
 insert into dtf_orders(client_id,status,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,service_id,machine_id,printer_id,order_kind)
 values(auth.uid(),'printing',100,100,1,100,'pickup','dtf',mid,'00000000-0000-0000-0000-000000000002','ready') returning id,dtf_orders.code into single_o,single_code;
 insert into dtf_order_images(order_id) values(single_o);
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m,needs_review) values(mid,'test','MD'||single_code||' review','completed',.5,1,true);
 assert (select status='printing' and slip_due_at is null from dtf_orders where id=single_o),'review must not close';
 insert into dtf_print_runs(machine_id,printer_key,job_name,outcome,reported_m,planned_m) values(mid,'test','MD'||single_code||' confirmed','completed',1,1);
 assert (select status='ready_pickup' and slip_due_at is not null from dtf_orders where id=single_o),'single file auto completion';
 assert jsonb_array_length(dtf_quality_runs(current_date-1,current_date+1,null,null))=5;
 perform set_config('test.run',r::text,true);
 perform set_config('test.cancelled_run',cancelled_run::text,true);
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$begin
 assert jsonb_array_length(dtf_quality_runs(current_date-1,current_date+1,null,null))=0;
 begin perform dtf_quality_assess(current_setting('test.run')::uuid,.7,'unauthorized',gen_random_uuid());raise exception 'FAIL unauthorized';exception when insufficient_privilege then null;end;
end$$;
-- The assigned printer may classify a terminal cancellation once, without consuming film again.
insert into nexus_station_private.run_owner(run_id,worker_id)
values(current_setting('test.cancelled_run')::uuid,auth.uid());
do $$
declare rid uuid:=current_setting('test.cancelled_run')::uuid; req uuid:=gen_random_uuid(); result jsonb; listed jsonb;
begin
 assert jsonb_array_length(dtf_quality_runs(current_date-1,current_date+1,null,null))=1,'only own assigned run';
 begin
   perform dtf_quality_assess(rid,.9,'too much',gen_random_uuid());
   raise exception 'FAIL accepted length exceeds reading';
 exception when others then if sqlerrm='FAIL accepted length exceeds reading' then raise;end if;end;
 result:=dtf_quality_assess(rid,.4,'partial cancellation',req);
 assert (result->>'accepted_m')::numeric=.4;
 assert dtf_quality_assess(rid,.4,'partial cancellation',req)=result;
 listed:=dtf_quality_runs(current_date-1,current_date+1,null,null)->0;
 assert (listed->>'waste_m')::numeric=.4 and (listed->>'remaining_m')::numeric=.6;
 assert (select deducted_m=.8 from public.dtf_print_runs where id=rid),'classification never deducts stock again';
end$$;
rollback;

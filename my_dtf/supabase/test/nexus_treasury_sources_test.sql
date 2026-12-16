\set ON_ERROR_STOP on
begin;
create role anon;create role authenticated;create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.dtf_profiles(id uuid primary key,role text not null,full_name text not null,active boolean not null default true);
create function public.dtf_my_role() returns text language sql stable security definer set search_path='' as $$select role from public.dtf_profiles where id=auth.uid() and active$$;
create table public.dtf_attendance(id bigint generated always as identity primary key,user_id uuid references public.dtf_profiles(id),work_date date not null,clock_in timestamptz,clock_out timestamptz,auto_closed boolean not null default false);
create table public.dtf_payments(id bigint primary key,amount numeric,method text,received_by uuid,created_at timestamptz default now());
create table public.dtf_courier_settlements(id bigint primary key,amount numeric,note text,received_by uuid,created_at timestamptz default now());
create table public.dtf_supplier_payments(id bigint primary key,amount numeric,note text,created_by uuid,created_at timestamptz default now());
create table public.dtf_supplier_purchases(id bigint primary key,paid_now numeric,note text,created_by uuid);
create schema nexus_push_private;
create function nexus_push_private.personal_event(uuid,text,text) returns void language plpgsql as $$begin return;end$$;
grant usage on schema public,auth to authenticated;
insert into public.dtf_profiles(id,role,full_name) values
('00000000-0000-0000-0000-000000000001','admin','Admin'),
('00000000-0000-0000-0000-000000000002','printer','Worker'),
('00000000-0000-0000-0000-000000000003','courier','Courier'),
('00000000-0000-0000-0000-000000000004','manager','Manager');
\ir ../061_nexus_payroll.sql
\ir ../064_nexus_payroll_reports.sql
\ir ../066_nexus_payroll_pro.sql
\ir ../067_nexus_cashbox.sql
\ir ../068_nexus_treasury_core.sql
\ir ../069_nexus_treasury_payroll.sql
\ir ../070_nexus_treasury_sources.sql
-- Stub existing business RPCs only; their independent business regressions are in the main CI.
create function public.dtf_supplier_pay(p_supplier uuid,p_amount numeric,p_note text) returns jsonb language plpgsql as $$begin
 insert into public.dtf_supplier_payments(id,amount,note,created_by) values(100,p_amount,p_note,auth.uid());return jsonb_build_object('debt',0);end$$;
create function public.dtf_courier_settle(p_courier uuid,p_amount numeric,p_note text) returns jsonb language plpgsql as $$begin
 insert into public.dtf_courier_settlements(id,amount,note,received_by) values(100,p_amount,p_note,auth.uid());return jsonb_build_object('balance',0);end$$;
create function public.dtf_counter_pay(p_order uuid,p_amount numeric,p_method text,p_note text) returns jsonb language plpgsql as $$begin
 insert into public.dtf_payments(id,amount,method,received_by) values(100,p_amount,p_method,auth.uid());return jsonb_build_object('payment_id',100);end$$;
create function public.dtf_client_pay_debt(p_client uuid,p_amount numeric,p_method text,p_note text) returns jsonb language plpgsql as $$begin
 insert into public.dtf_payments(id,amount,method,received_by) values(101,p_amount,p_method,auth.uid());return jsonb_build_object('debt',0);end$$;
\ir ../071_nexus_treasury_payments.sql
\ir ../072_nexus_treasury_reports.sql
\ir ../130_nexus_treasury_nonblocking_close.sql
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();p jsonb;d date:=(clock_timestamp() at time zone 'Africa/Algiers')::date;session_id uuid;
begin
 perform public.dtf_cashbox_open(d-1,100000,gen_random_uuid());
 insert into public.dtf_payments(id,amount,method,received_by) values(1,100,'cash',auth.uid());
 perform public.dtf_treasury_initialize(50000,100000,200000,gen_random_uuid());
 assert nexus_treasury_private.balance('reception')=50000;
 begin insert into public.dtf_payments(id,amount,method,received_by) values(2,100,'cash',auth.uid());raise exception 'FAIL closed drawer accepted';exception when others then if sqlerrm='FAIL closed drawer accepted' then raise;end if;end;
 p:=public.dtf_treasury_open(50000,'',gen_random_uuid());session_id:=(p->>'id')::uuid;
 insert into public.dtf_payments(id,amount,method,received_by) values(3,100,'cash',auth.uid()),(4,200,'transfer',auth.uid()),(5,300,'cash','00000000-0000-0000-0000-000000000003');
 assert nexus_treasury_private.balance('reception')=60000;
 insert into public.dtf_supplier_payments(id,amount,note,created_by) values(1,250,'supplier',auth.uid());
 insert into public.dtf_courier_settlements(id,amount,note,received_by) values(1,300,'courier',auth.uid());
 insert into public.dtf_supplier_purchases(id,paid_now,note,created_by) values(1,50,'paid purchase',auth.uid()),(2,0,'unpaid purchase',auth.uid());
 assert (public.dtf_treasury_pending()->>'count')::bigint=3;
 perform public.dtf_treasury_resolve('supplier_purchase',1,'transfer',null,gen_random_uuid());
 -- Simulate closing by another authorized operator, with an actual variance and pending sources.
 begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  begin perform public.dtf_treasury_close(session_id,61000,50000,11000,0,'test',gen_random_uuid());raise exception 'FAIL worker close';exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
  begin perform public.dtf_treasury_close(session_id,61000,50000,11000,0,'',gen_random_uuid());raise exception 'FAIL missing reason';exception when others then if sqlerrm<>'يرجى تسجيل سبب فرق الجرد قبل الإغلاق' then raise;end if;end;
  p:=public.dtf_treasury_close(session_id,61000,50000,11000,0,'test variance',gen_random_uuid());
  assert (p->>'closing_pending_count')::bigint=2;
  assert (p->>'closing_expected')::bigint=60000;
  assert (p->>'closed_by')::uuid=auth.uid();
  assert nexus_treasury_private.balance('reception')=50000;
  assert nexus_treasury_private.balance('vault1')=111000;
  assert (public.dtf_treasury_pending()->>'count')::bigint=2;
  assert public.dtf_treasury_close(session_id,61000,50000,11000,0,'test variance',(p->>'close_request')::uuid)=p;
  raise exception 'ROLLBACK_CLOSE_TEST';
 exception when others then if sqlerrm<>'ROLLBACK_CLOSE_TEST' then raise;end if;end;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 assert nexus_treasury_private.balance('vault1')=100000;
 perform public.dtf_treasury_resolve('supplier',1,'cash','vault2',a);
 perform public.dtf_treasury_resolve('supplier',1,'cash','vault2',a);
 perform public.dtf_treasury_resolve('courier',1,'transfer',null,b);
 assert nexus_treasury_private.balance('vault2')=175000;
 assert (public.dtf_treasury_pending()->>'count')::bigint=0;
 begin delete from public.dtf_payments where id=3;raise exception 'FAIL linked delete';exception when others then if sqlerrm='FAIL linked delete' then raise;end if;end;
 begin perform public.dtf_cashbox_manual(d,'in',1000,'test',gen_random_uuid());raise exception 'FAIL legacy write';exception when others then if sqlerrm='FAIL legacy write' then raise;end if;end;
 perform public.dtf_treasury_close(session_id,60000,50000,10000,0,'',gen_random_uuid());
 assert nexus_treasury_private.balance('reception')=50000;
 assert nexus_treasury_private.balance('vault1')=110000;
end$$;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid:=gen_random_uuid();u uuid:=gen_random_uuid();p jsonb;
begin
 perform public.dtf_treasury_open(50000,'',gen_random_uuid());
 p:=public.dtf_treasury_customer_pay('counter',u,120,'cash','sale',a);
 assert public.dtf_treasury_customer_pay('counter',u,120,'cash','sale',a)=p;
 assert nexus_treasury_private.balance('reception')=62000;
 p:=public.dtf_treasury_source_pay('supplier',u,50,'debt','cash','vault1',b);
 assert public.dtf_treasury_source_pay('supplier',u,50,'debt','cash','vault1',b)=p;
 assert nexus_treasury_private.balance('vault1')=105000;
 p:=public.dtf_treasury_source_pay('courier',u,200,'collection','cash','vault2',c);
 assert public.dtf_treasury_source_pay('courier',u,200,'collection','cash','vault2',c)=p;
 assert nexus_treasury_private.balance('vault2')=195000;
 assert (public.dtf_treasury_pending()->>'count')::bigint=0;
 assert (select count(*) from nexus_treasury_private.requests)=3;
end$$;
do $$
declare d date:=(now() at time zone 'Africa/Algiers')::date;a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();p jsonb;
begin
 perform public.dtf_treasury_move('expense','reception',null,5000,'test','cleaning',a);
 p:=public.dtf_treasury_period(d,d,null);assert (p->>'directExpense')::bigint=5000;
 perform public.dtf_treasury_reverse(a,'correction',b);perform public.dtf_treasury_reverse(a,'correction',b);
 p:=public.dtf_treasury_period(d,d,null);assert (p->>'directExpense')::bigint=0;
 assert nexus_treasury_private.balance('reception')=62000;
 begin perform public.dtf_treasury_reverse(a,'duplicate',gen_random_uuid());raise exception 'FAIL repeated correction';exception when others then if sqlerrm='FAIL repeated correction' then raise;end if;end;
end$$;
rollback;

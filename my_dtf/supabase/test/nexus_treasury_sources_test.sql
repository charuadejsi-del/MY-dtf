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
('00000000-0000-0000-0000-000000000003','courier','Courier');
\ir ../061_nexus_payroll.sql
\ir ../064_nexus_payroll_reports.sql
\ir ../066_nexus_payroll_pro.sql
\ir ../067_nexus_cashbox.sql
\ir ../068_nexus_treasury_core.sql
\ir ../069_nexus_treasury_payroll.sql
\ir ../070_nexus_treasury_sources.sql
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
 begin perform public.dtf_treasury_close(session_id,60000,50000,10000,0,'',gen_random_uuid());raise exception 'FAIL close with pending';exception when others then if sqlerrm='FAIL close with pending' then raise;end if;end;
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
rollback;

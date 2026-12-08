\set ON_ERROR_STOP on
begin;
create role anon;create role authenticated;create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.dtf_profiles(id uuid primary key,role text not null,full_name text not null,active boolean not null default true);
create function public.dtf_my_role() returns text language sql stable security definer set search_path='' as $$select role from public.dtf_profiles where id=auth.uid() and active$$;
create table public.dtf_attendance(id bigint generated always as identity primary key,user_id uuid references public.dtf_profiles(id),work_date date not null,clock_in timestamptz,clock_out timestamptz,auto_closed boolean not null default false);
create table public.dtf_payments(id bigint primary key,amount numeric,method text,received_by uuid,created_at timestamptz default now());
create table public.dtf_courier_settlements(id bigint primary key,amount numeric,created_at timestamptz default now());
create table public.dtf_supplier_payments(id bigint primary key,amount numeric,created_at timestamptz default now());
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
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare d date:=(now() at time zone 'Africa/Algiers')::date;w uuid:='00000000-0000-0000-0000-000000000002';a uuid:=gen_random_uuid();s uuid:=gen_random_uuid();bad uuid:=gen_random_uuid();p jsonb;
begin
 perform public.dtf_cashbox_open(d-1,100000,gen_random_uuid());
 perform public.dtf_treasury_initialize(50000,100000,200000,gen_random_uuid());
 perform public.dtf_treasury_open(50000,'',gen_random_uuid());
 perform public.dtf_payroll_rate(w,d,10000);perform public.dtf_payroll_day(w,d,120,'test');
 begin perform public.dtf_payroll_advance_v2(w,d,1000,'no source',gen_random_uuid(),'cash');raise exception 'FAIL legacy cash accepted';exception when others then if sqlerrm='FAIL legacy cash accepted' then raise;end if;end;
 perform public.dtf_treasury_payroll_advance(w,d,5000,'test',a,'cash','reception');
 perform public.dtf_treasury_payroll_advance(w,d,5000,'test',a,'cash','reception');
 begin perform public.dtf_treasury_payroll_settle(w,d,d,15000,'cash',bad,99999,5000,0,120,'vault1');raise exception 'FAIL stale settlement';exception when others then if sqlerrm='FAIL stale settlement' then raise;end if;end;
 assert not exists(select 1 from nexus_treasury_private.journal where id=bad);
 p:=public.dtf_treasury_payroll_settle(w,d,d,15000,'cash',s,20000,5000,0,120,'vault1');
 assert (p->>'remaining')::bigint=0;
 assert public.dtf_treasury_payroll_settle(w,d,d,15000,'cash',s,20000,5000,0,120,'vault1')=p;
 assert nexus_treasury_private.balance('reception')=45000;
 assert nexus_treasury_private.balance('vault1')=85000;
 assert nexus_treasury_private.balance('vault2')=200000;
 assert (select count(*) from nexus_treasury_private.journal where kind in ('payroll_payment','payroll_advance'))=2;
 assert (select count(*) from nexus_payroll_private.advances)=1;
 assert (select count(*) from nexus_payroll_private.slips)=1;
 assert (select amount from nexus_cash_private.opening)=100000;
end$$;
rollback;

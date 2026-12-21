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
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare d date:=(now() at time zone 'Africa/Algiers')::date;w uuid:='00000000-0000-0000-0000-000000000002';req uuid:=gen_random_uuid();m uuid:=gen_random_uuid();p jsonb;
begin
 assert not (public.dtf_cashbox_report(d,d)->>'configured')::boolean;
 perform public.dtf_cashbox_open(d,100000,req);perform public.dtf_cashbox_open(d,100000,req);
 perform public.dtf_cashbox_manual(d,'in',20000,'other verified receipt',m);perform public.dtf_cashbox_manual(d,'in',20000,'other verified receipt',m);
 perform public.dtf_payroll_rate(w,d,10000);perform public.dtf_payroll_day(w,d,90,'test');
 perform public.dtf_payroll_advance_v2(w,d,5000,'test',gen_random_uuid(),'cash');
 perform public.dtf_payroll_settle(w,d,d,10000,'cash',gen_random_uuid(),15000,5000,0,90);
 insert into public.dtf_payments(id,amount,method,received_by) values(1,300,'cash',auth.uid()),(2,800,'cash','00000000-0000-0000-0000-000000000003');
 insert into public.dtf_courier_settlements(id,amount) values(1,250);
 insert into public.dtf_supplier_payments(id,amount) values(1,40);
 p:=public.dtf_cashbox_report(d,d);assert (p->>'pendingCount')::bigint=3;
 perform public.dtf_cashbox_classify('customer',1,d,'cash');perform public.dtf_cashbox_classify('customer',1,d,'cash');
 perform public.dtf_cashbox_classify('courier',1,d,'transfer');perform public.dtf_cashbox_classify('supplier',1,d,'cash');
 p:=public.dtf_cashbox_report(d,d);
 assert (p->>'pendingCount')::bigint=0 and (p->>'income')::bigint=50000 and (p->>'outflow')::bigint=19000 and (p->>'payrollOut')::bigint=15000 and (p->>'closing')::bigint=131000;
 begin perform public.dtf_cashbox_classify('customer',2,d,'cash');raise exception 'courier collection incorrectly counted';exception when others then if sqlerrm='courier collection incorrectly counted' then raise;end if;end;
 begin perform public.dtf_cashbox_classify('courier',1,d,'cash');raise exception 'classification changed';exception when others then if sqlerrm='classification changed' then raise;end if;end;
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$begin
 begin perform public.dtf_cashbox_report(current_date-1,current_date-1);raise exception 'worker accessed cashbox';exception when others then if sqlerrm='worker accessed cashbox' then raise;end if;end;
end$$;
reset role;
rollback;

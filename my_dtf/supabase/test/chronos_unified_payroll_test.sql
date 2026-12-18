\set ON_ERROR_STOP on
begin;
create role anon;create role authenticated;create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.dtf_profiles(id uuid primary key,auth_user_id uuid,role text not null,full_name text not null,active boolean not null default true);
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
update public.dtf_profiles set auth_user_id=id;
create table public.dtf_notifications(id bigint generated always as identity primary key,user_id uuid references public.dtf_profiles(id),title text,body text);
create function public.dtf_today() returns date language sql stable as $$select (now() at time zone 'Africa/Algiers')::date$$;
create publication supabase_realtime;
\ir chronos_foundation_fixture.sql
\ir ../173_nexus_chronos_link_admin.sql
\ir ../174_chronos_personnel_estimates.sql
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare d date:=public.dtf_today()-1; w uuid:='00000000-0000-0000-0000-000000000002'; n uuid:='00000000-0000-0000-0000-000000000009'; s text:='TESTCHRONOS175';
begin
 perform public.dtf_payroll_rate(w,d,10000);
 perform public.dtf_payroll_day(w,d,120,'test legacy');
 perform public.chronos_personnel_create(n,'Synthetic worker without account','Production');
 perform public.chronos_personnel_rate('local',n,d,30000);
 insert into nexus_chronos_private.events(event_key,device_serial,pin,punched_at,local_day,status,verify,source) values
 (repeat('c',63)||'1',s,'91',(d::timestamp+interval '8 hours') at time zone 'Africa/Algiers',d,0,1,'historical'),
 (repeat('c',63)||'2',s,'91',(d::timestamp+interval '12 hours') at time zone 'Africa/Algiers',d,1,1,'historical');
 perform public.chronos_link_correct(s,'91',null,'Synthetic worker without account');
 perform public.chronos_personnel_attach(n,s,'91');
end $$;
\ir ../175_chronos_unified_payroll_candidate.sql
do $$
declare d date:=public.dtf_today()-1; w uuid:='00000000-0000-0000-0000-000000000002'; n uuid:='00000000-0000-0000-0000-000000000009'; a uuid:=gen_random_uuid(); slip uuid:=gen_random_uuid(); bad uuid:=gen_random_uuid(); p jsonb; result jsonb;
begin
 assert (select count(*) from nexus_payroll_private.worker_identity)=2;
 assert not exists(select 1 from public.dtf_profiles where id=n);
 assert (select rate from nexus_payroll_private.rates where worker_id=n and effective=d)=30000;
 p:=public.dtf_payroll_preview(w,d,d);
 assert (p->>'gross')::bigint=20000 and (p->>'minutes')::int=120;
 p:=public.dtf_payroll_preview(n,d,d);
 assert (p->>'gross')::bigint=0;
 begin perform public.chronos_personnel_confirm_day(n,d,241,'wrong duration');raise exception 'FAIL wrong duration accepted';exception when others then if sqlerrm='FAIL wrong duration accepted' then raise;end if;end;
 perform public.chronos_personnel_confirm_day(n,d,240,'reviewed synthetic punches');
 p:=public.dtf_payroll_preview(n,d,d);assert (p->>'gross')::bigint=120000 and (p->>'minutes')::int=240;
 perform public.dtf_cashbox_open(d,100000,gen_random_uuid());
 perform public.dtf_treasury_initialize(50000,100000,200000,gen_random_uuid());
 perform public.dtf_treasury_open(50000,'',gen_random_uuid());
 perform public.dtf_treasury_payroll_advance(n,public.dtf_today(),10000,'test',a,'cash','reception');
 perform public.dtf_treasury_payroll_advance(n,public.dtf_today(),10000,'test',a,'cash','reception');
 begin perform public.dtf_treasury_payroll_settle(n,d,public.dtf_today(),110000,'cash',bad,99999,10000,0,240,'vault2');raise exception 'FAIL stale settlement';exception when others then if sqlerrm='FAIL stale settlement' then raise;end if;end;
 assert not exists(select 1 from nexus_treasury_private.journal where id=bad);
 p:=public.dtf_treasury_payroll_settle(n,d,public.dtf_today(),110000,'cash',slip,120000,10000,0,240,'vault2');
 assert (p->>'remaining')::bigint=0;
 assert public.dtf_treasury_payroll_settle(n,d,public.dtf_today(),110000,'cash',slip,120000,10000,0,240,'vault2')=p;
 assert nexus_treasury_private.balance('reception')=40000 and nexus_treasury_private.balance('vault2')=90000;
 assert (select count(*) from nexus_payroll_private.advances where worker_id=n)=1;
 assert (select count(*) from nexus_payroll_private.slips where worker_id=n)=1;
 assert not exists(select 1 from public.dtf_notifications where user_id=n);
 begin perform public.chronos_personnel_rate('local',n,d,40000);raise exception 'FAIL closed rate accepted';exception when others then if sqlerrm='FAIL closed rate accepted' then raise;end if;end;
 begin perform public.chronos_personnel_confirm_day(n,d,240,'already closed');raise exception 'FAIL closed day accepted';exception when others then if sqlerrm='FAIL closed day accepted' then raise;end if;end;
 result:=public.dtf_payroll_cost_report(d,public.dtf_today());assert (result->>'gross')::bigint=140000 and (result->>'advances')::bigint=10000 and (result->>'payments')::bigint=110000;
 assert (select mode from nexus_chronos_private.config)='LEGACY';
 assert not has_function_privilege('anon','public.chronos_personnel_confirm_day(uuid,date,integer,text)','EXECUTE');
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$begin
 begin perform public.dtf_payroll_preview('00000000-0000-0000-0000-000000000009',public.dtf_today()-1,public.dtf_today());raise exception 'FAIL unauthorized';exception when others then if sqlerrm='FAIL unauthorized' then raise;end if;end;
 assert (public.dtf_payroll_my_preview(public.dtf_today()-1,public.dtf_today())->>'workerId')=auth.uid()::text;
end $$;
reset role;
rollback;

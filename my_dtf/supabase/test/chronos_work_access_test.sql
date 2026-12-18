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
\ir ../176_chronos_zkteco_payroll_candidate.sql
create schema nexus_security_private;
create table public.dtf_staff_pins(user_id uuid primary key,pin_hash text);
create table public.dtf_settings(id int primary key,work_end_time time);
insert into public.dtf_settings values(1,'18:00');
create function nexus_security_private.staff_pin_guard(p_pin text) returns boolean language sql as $$select public.dtf_my_role() in ('printer','designer','manager','counter','presser','admin','courier') and p_pin='1234' and exists(select 1 from public.dtf_staff_pins where user_id=auth.uid())$$;
insert into public.dtf_staff_pins values('00000000-0000-0000-0000-000000000002','synthetic');
create type public.dtf_role as enum ('admin','client','manager','designer','printer','counter','presser','courier');
\ir ../177_chronos_work_access_candidate.sql
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$
declare a public.dtf_attendance; st record;
begin
 select * into st from public.dtf_pin_status();assert st.has_pin and not st.clocked_in and st.since is null;
 begin perform public.dtf_require_shift();raise exception 'FAIL work gate bypass';exception when others then if sqlerrm='FAIL work gate bypass' then raise;end if;end;
 a:=public.dtf_clock_in('9999');assert a.id is null;
 a:=public.dtf_clock_in('1234');assert a.id is not null and a.clock_in is null;
 perform public.dtf_require_shift();
 select * into st from public.dtf_pin_status();assert st.clocked_in and st.since is null;
 assert (select count(*) from public.dtf_attendance)=0;
 begin insert into public.dtf_attendance(user_id,work_date) values(auth.uid(),public.dtf_today());raise exception 'FAIL old insert allowed';exception when others then if sqlerrm='FAIL old insert allowed' then raise;end if;end;
 a:=public.dtf_clock_out('1234');assert a.clock_in is null and a.clock_out is null;
 select * into st from public.dtf_pin_status();assert not st.clocked_in;
 assert (select count(*) from public.dtf_attendance)=0;
 assert (select count(*) from public.chronos_account_attendance(public.dtf_today()-30,public.dtf_today()))=0;
 assert not has_function_privilege('anon','public.chronos_account_attendance(date,date)','EXECUTE');
end $$;
-- Test real protocol-shaped events independently of the PIN authorization.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare w uuid:='00000000-0000-0000-0000-000000000002'; tok text; a timestamptz:=now()-interval '3 minutes'; b timestamptz:=now()-interval '1 minute'; st record; r jsonb;
begin
 tok:=public.chronos_station_enroll('TESTLIVE177','Synthetic station');
 perform public.chronos_link_set('TESTLIVE177','96',w,null,(a at time zone 'Africa/Algiers')::date);
 r:=public.chronos_ingest(tok,jsonb_build_array(jsonb_build_object('key',repeat('f',63)||'1','serial','TESTLIVE177','pin','96','at',a,'status',0,'verify',1,'source','adms')));
 assert (r->>'stored')::int=1;
 perform set_config('request.jwt.claim.sub',w::text,true);
 select * into st from public.dtf_pin_status();assert st.clocked_in and st.since=a;
 perform public.dtf_require_shift();
 assert (select count(*) from nexus_chronos_private.work_access)=0;
 r:=public.chronos_ingest(tok,jsonb_build_array(jsonb_build_object('key',repeat('f',63)||'2','serial','TESTLIVE177','pin','96','at',b,'status',1,'verify',1,'source','adms')));
 assert (r->>'stored')::int=1;
 select * into st from public.dtf_pin_status();assert not st.clocked_in and st.since is null;
 assert (select count(*) from public.dtf_attendance)=0;
 assert exists(select 1 from public.chronos_account_attendance(public.dtf_today()-1,public.dtf_today()) where user_id=w and clock_in=a and clock_out=b);
end $$;
rollback;

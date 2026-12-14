\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create table public.dtf_profiles(
 id uuid primary key, role text not null default 'client', full_name text not null,
 special_price numeric, credit_allowed boolean not null default false,
 invoice_enabled boolean not null default false, active boolean not null default true,
 created_at timestamptz not null default now(),
 deleted_at timestamptz, deleted_by uuid, stopped_at timestamptz, stopped_by uuid,
 must_change_password boolean not null default false, temp_pw_expires_at timestamptz
);
create function public.dtf_my_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.dtf_profiles where id=auth.uid() and active
$$;
grant usage on schema public,auth to authenticated,anon,service_role;
grant select,insert,update on public.dtf_profiles to authenticated,service_role;
alter table public.dtf_profiles enable row level security;
create policy own_or_admin on public.dtf_profiles for all to authenticated
 using(id=auth.uid() or public.dtf_my_role()='admin')
 with check(id=auth.uid() or public.dtf_my_role()='admin');
create policy service_fixture on public.dtf_profiles for all to service_role using(true) with check(true);
insert into public.dtf_profiles(id,role,full_name) values
 ('00000000-0000-0000-0000-000000000001','admin','Admin'),
 ('00000000-0000-0000-0000-000000000002','client','Client'),
 ('00000000-0000-0000-0000-000000000003','printer','Printer');
\ir ../065_nexus_profile_security.sql
\ir ../154_profile_lifecycle_guard.sql
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
update public.dtf_profiles set full_name='Updated client' where id=auth.uid();
DO $test$
DECLARE field text; expr text; rejected boolean;
BEGIN
 FOR field,expr IN SELECT * FROM (VALUES
 ('deleted_at','now()'),('deleted_by','id'),('stopped_at','now()'),('stopped_by','id'),
 ('must_change_password','true'),('temp_pw_expires_at','now() + interval ''1 day''')
 ) AS v(field,expr) LOOP
  rejected:=false;
  BEGIN
   EXECUTE format('UPDATE public.dtf_profiles SET %I=%s WHERE id=auth.uid()',field,expr);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Direct lifecycle write accepted: %',field; END IF;
 END LOOP;
 UPDATE public.dtf_profiles SET full_name='Updated client' WHERE id=auth.uid();
 IF NOT EXISTS(SELECT 1 FROM public.dtf_profiles WHERE full_name='Updated client') THEN RAISE EXCEPTION 'Normal edit blocked';END IF;
 
END $test$;
do $$
begin
 assert (select full_name='Updated client' from public.dtf_profiles where id=auth.uid());
 begin
  update public.dtf_profiles set special_price=1 where id=auth.uid();
  raise exception 'FAIL: client price modification accepted';
 exception when insufficient_privilege then null; end;
 begin
  update public.dtf_profiles set invoice_enabled=true where id=auth.uid();
  raise exception 'FAIL: client invoice modification accepted';
 exception when insufficient_privilege then null; end;
 begin
  update public.dtf_profiles set credit_allowed=true where id=auth.uid();
  raise exception 'FAIL: client credit modification accepted';
 exception when insufficient_privilege then null; end;
 begin
  update public.dtf_profiles set active=false where id=auth.uid();
  raise exception 'FAIL: client activation modification accepted';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $$
begin
 begin
  insert into public.dtf_profiles(id,full_name,special_price) values(auth.uid(),'New client',1);
  raise exception 'FAIL: signup accepted special price';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.dtf_profiles(id,full_name,must_change_password) values(auth.uid(),'New client',true);
  raise exception 'FAIL: signup accepted password recovery metadata';
 exception when insufficient_privilege then null; end;
 insert into public.dtf_profiles(id,full_name) values(auth.uid(),'New client');
 assert (select special_price is null and not credit_allowed from public.dtf_profiles where id=auth.uid());
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
update public.dtf_profiles set active=false where id='00000000-0000-0000-0000-000000000003';
do $$begin assert (select not active from public.dtf_profiles where id='00000000-0000-0000-0000-000000000003');end$$;
reset role;
rollback;

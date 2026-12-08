\set ON_ERROR_STOP on
begin;
create role anon;create role authenticated;create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.dtf_profiles(id uuid primary key,role text not null,full_name text not null,active boolean not null default true);
create function public.dtf_my_role() returns text language sql stable security definer set search_path='' as $$select role from public.dtf_profiles where id=auth.uid() and active$$;
create table public.dtf_attendance(id bigint generated always as identity primary key,user_id uuid references public.dtf_profiles(id),work_date date not null,clock_in timestamptz,clock_out timestamptz,auto_closed boolean not null default false);
create table public.dtf_notifications(id bigint generated always as identity primary key,user_id uuid references public.dtf_profiles(id),title text,body text);
create schema nexus_push_private;
create function nexus_push_private.personal_event(uuid,text,text) returns void language plpgsql as $$begin return;end$$;
grant usage on schema public,auth to authenticated;
insert into public.dtf_profiles(id,role,full_name) values
('00000000-0000-0000-0000-000000000001','admin','Admin'),
('00000000-0000-0000-0000-000000000002','printer','Worker A'),
('00000000-0000-0000-0000-000000000003','designer','Worker B'),
('00000000-0000-0000-0000-000000000004','client','Client');
\ir ../061_nexus_payroll.sql
\ir ../064_nexus_payroll_reports.sql
\ir ../066_nexus_payroll_pro.sql
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare w uuid:='00000000-0000-0000-0000-000000000002'; b uuid:='00000000-0000-0000-0000-000000000003'; p jsonb;s jsonb;req uuid:=gen_random_uuid();a uuid:=gen_random_uuid(); batch jsonb;
begin
 perform public.dtf_payroll_rate(w,'2025-01-01',10000);
 perform public.dtf_payroll_rate(b,'2025-01-01',10000);
 perform public.dtf_payroll_day(w,'2025-01-01',120,'test');
 perform public.dtf_payroll_day(w,'2025-02-01',240,'test');
 perform public.dtf_payroll_day(w,'2025-03-01',60,'test');
 perform public.dtf_payroll_advance_v2(w,'2025-01-01',50000,'test',a,'cash');
 perform public.dtf_payroll_advance_v2(w,'2025-01-01',50000,'test',a,'cash');
 p:=public.dtf_payroll_preview(w,'2025-01-01','2025-01-31');
 assert (p->>'gross')::bigint=20000 and (p->>'carryOut')::bigint=30000 and (p->>'remaining')::bigint=0;
 s:=public.dtf_payroll_settle(w,'2025-01-01','2025-01-31',0,'cash',req,20000,50000,0,120);
 assert (s->>'carryOut')::bigint=30000;
 assert public.dtf_payroll_settle(w,'2025-01-01','2025-01-31',0,'cash',req,20000,50000,0,120)=s;
 p:=public.dtf_payroll_preview(w,'2025-02-01','2025-02-28');
 assert (p->>'carryIn')::bigint=30000 and (p->>'advance')::bigint=30000 and (p->>'remaining')::bigint=10000;
 assert jsonb_array_length(p->'advances')=0;
 perform public.dtf_payroll_day(b,'2025-02-01',60,'test');
 batch:=jsonb_build_array(
 jsonb_build_object('worker',w,'from','2025-02-01','to','2025-02-28','amount',10000,'method','cash','request',gen_random_uuid(),'gross',40000,'advance',30000,'paid',0,'minutes',240),
 jsonb_build_object('worker',b,'from','2025-02-01','to','2025-02-28','amount',10000,'method','transfer','request',gen_random_uuid(),'gross',10000,'advance',0,'paid',0,'minutes',60));
 begin perform public.dtf_payroll_settle_batch(jsonb_set(batch,'{1,amount}','99999'));raise exception 'batch accepted invalid amount';exception when others then if sqlerrm='batch accepted invalid amount' then raise;end if;end;
 assert (select count(*) from nexus_payroll_private.slips)=1;
 s:=public.dtf_payroll_settle_batch(batch);assert jsonb_array_length(s)=2;
 assert public.dtf_payroll_settle_batch(batch)=s;
 p:=public.dtf_payroll_preview(w,'2025-03-01','2025-03-31');
 assert (p->>'carryIn')::bigint=0 and (p->>'remaining')::bigint=10000;
 p:=public.dtf_payroll_cost_report('2025-01-01','2025-01-31');
 assert (p->>'cash_advances')::bigint=50000 and (p->>'gross')::bigint=20000;
 assert (select count(*) from public.dtf_notifications)=4;
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$declare p jsonb;begin
 p:=public.dtf_payroll_my_preview('2025-03-01','2025-03-31');
 assert p->>'workerId'=auth.uid()::text;
 begin perform public.dtf_payroll_preview('00000000-0000-0000-0000-000000000003','2025-03-01','2025-03-31');raise exception 'other worker accessible';exception when others then if sqlerrm='other worker accessible' then raise;end if;end;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $$begin
 begin perform public.dtf_payroll_my_preview('2025-03-01','2025-03-31');raise exception 'client payroll accessible';exception when others then if sqlerrm='client payroll accessible' then raise;end if;end;
end$$;
reset role;
rollback;

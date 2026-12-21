\set ON_ERROR_STOP on
begin;
create role anon;create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.dtf_profiles(id uuid primary key,role text,active boolean not null default true);
create function public.dtf_my_role() returns text language sql stable security definer set search_path='' as $$select role from public.dtf_profiles where id=auth.uid() and active$$;
grant usage on schema public,auth to authenticated;
insert into public.dtf_profiles values ('00000000-0000-0000-0000-000000000001','admin',true),('00000000-0000-0000-0000-000000000002','counter',true),('00000000-0000-0000-0000-000000000003','client',true);
\ir ../068_nexus_treasury_core.sql
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare req uuid:=gen_random_uuid();p jsonb;
begin
 assert not (public.dtf_treasury_report()->>'configured')::boolean;
 perform public.dtf_treasury_initialize(50000,35000000,18000000,req);
 perform public.dtf_treasury_initialize(50000,35000000,18000000,req);
 begin perform public.dtf_treasury_initialize(0,0,0,req);raise exception 'FAIL duplicate init';exception when others then if sqlerrm='FAIL duplicate init' then raise;end if;end;
 p:=public.dtf_treasury_report();
 assert (select sum((a->>'balance')::bigint) from jsonb_array_elements(p->'accounts') a)=53050000;
 perform public.dtf_treasury_expense_limit(50000);
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$
declare req uuid:=gen_random_uuid();id uuid:=gen_random_uuid();p jsonb;
begin
 p:=public.dtf_treasury_report();assert jsonb_array_length(p->'accounts')=1;
 begin perform public.dtf_treasury_open(40000,'wrong',req);raise exception 'FAIL variance accepted';exception when others then if sqlerrm='FAIL variance accepted' then raise;end if;end;
 perform public.dtf_treasury_open(50000,'',req);
 perform public.dtf_treasury_open(50000,'',req);
 perform public.dtf_treasury_move('expense','reception',null,20000,'cleaning','cleaning',id);
 perform public.dtf_treasury_move('expense','reception',null,20000,'cleaning','cleaning',id);
 begin perform public.dtf_treasury_move('withdrawal','vault1',null,100,'test',null,gen_random_uuid());raise exception 'FAIL vault access';exception when insufficient_privilege then null;end;
 begin perform public.dtf_treasury_move('expense','reception',null,40000,'test','other',gen_random_uuid());raise exception 'FAIL overdraft';exception when others then if sqlerrm='FAIL overdraft' then raise;end if;end;
 assert (public.dtf_treasury_report()->'accounts'->0->>'balance')::bigint=30000;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare p jsonb;req uuid:=gen_random_uuid();id uuid:=gen_random_uuid();
begin
 perform public.dtf_treasury_move('deposit',null,'reception',3500000,'verified receipt',null,gen_random_uuid());
 p:=public.dtf_treasury_report();
 perform set_config('test.session',p->'session'->>'id',true);
 perform public.dtf_treasury_close((p->'session'->>'id')::uuid,3530000,50000,2000000,1480000,'',req);
 perform public.dtf_treasury_close((p->'session'->>'id')::uuid,3530000,50000,2000000,1480000,'',req);
 perform public.dtf_treasury_move('withdrawal','vault1',null,100000,'owner draw',null,id);
 perform public.dtf_treasury_move('withdrawal','vault1',null,100000,'owner draw',null,id);
 p:=public.dtf_treasury_report();
 assert (select (a->>'balance')::bigint from jsonb_array_elements(p->'accounts') a where a->>'code'='reception')=50000;
 assert (select (a->>'balance')::bigint from jsonb_array_elements(p->'accounts') a where a->>'code'='vault1')=36900000;
 assert (select (a->>'balance')::bigint from jsonb_array_elements(p->'accounts') a where a->>'code'='vault2')=19480000;
 assert p->'session'='null'::jsonb;
 assert jsonb_array_length(p->'sessions')=1;
 begin perform public.dtf_treasury_move('expense','reception',null,100,'test','other',gen_random_uuid());raise exception 'FAIL closed drawer';exception when others then if sqlerrm='FAIL closed drawer' then raise;end if;end;
 begin perform public.dtf_treasury_move('withdrawal','vault1',null,100000,'',null,gen_random_uuid());raise exception 'FAIL no reason';exception when others then if sqlerrm='FAIL no reason' then raise;end if;end;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$begin
 begin perform public.dtf_treasury_report();raise exception 'FAIL client access';exception when insufficient_privilege then null;end;
end$$;
reset role;
do $$begin assert not has_function_privilege('anon','public.dtf_treasury_report()','EXECUTE');assert not has_table_privilege('authenticated','nexus_treasury_private.journal','UPDATE');end$$;
rollback;

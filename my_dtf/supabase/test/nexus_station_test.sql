begin;
alter table public.dtf_print_runs add column if not exists started_at timestamptz;
-- migration applied by the workflow after fixture
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$
declare m1 uuid;m2 uuid;run uuid;u uuid:='00000000-0000-0000-0000-000000000002';token1 text:=repeat('a',64);token2 text:=repeat('b',64);t timestamptz;
begin
 insert into public.dtf_machines(active,service_id,status,printexp_id,name) values(true,'dtf','idle','NEXUS-PC1','PC1') returning id into m1;
 insert into public.dtf_machines(active,service_id,status,printexp_id,name) values(true,'dtf','idle','NEXUS-PC2','PC2') returning id into m2;
 assert public.dtf_station_pair('NEXUS-PC1','PC1',token1)=m1;
 assert public.dtf_station_pair('NEXUS-PC2','PC2',token2)=m2;
 perform set_config('request.jwt.claim.sub',u::text,true);
 begin perform public.dtf_station_claim('NEXUS-PC1',token2);raise exception 'test failed';exception when others then if sqlerrm='test failed' then raise;end if;end;
 perform public.dtf_station_claim('NEXUS-PC1',token1);perform public.dtf_station_claim('NEXUS-PC2',token2);
 assert (select count(*) from public.dtf_machines where id in (m1,m2) and assigned_operator_id=u)=2;
 t:=clock_timestamp();
 perform public.dtf_station_release('NEXUS-PC1',token1);
 assert (select assigned_operator_id from public.dtf_machines where id=m1) is null;
 assert (select assigned_operator_id from public.dtf_machines where id=m2)=u;
 insert into public.dtf_print_runs(machine_id,printer_key,job_name,started_at) values(m1,'NEXUS-PC1','test',t) returning id into run;
 assert (select worker_id from nexus_station_private.run_owner where run_id=run)=u;
 begin perform public.dtf_station_pair('NEXUS-PC1','PC1',token1);raise exception 'test failed';exception when others then if sqlerrm='test failed' then raise;end if;end;
 assert not has_function_privilege('anon','public.dtf_station_claim(text,text)','EXECUTE');
end$$;
rollback;

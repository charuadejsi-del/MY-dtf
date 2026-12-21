begin;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$
declare w uuid:='00000000-0000-0000-0000-000000000002';v jsonb;
begin
 perform public.dtf_payroll_rate(w,'2025-02-01',30000);
 perform public.dtf_payroll_day(w,'2025-02-01',480,'test');
 perform public.dtf_payroll_day(w,'2025-02-02',60,'test');
 perform public.dtf_payroll_advance(w,'2025-02-01',100000,'test',gen_random_uuid());
 v:=public.dtf_payroll_preview(w,'2025-02-01','2025-02-02');assert (v->>'gross')::bigint=270000;assert (v->>'remaining')::bigint=170000;
 perform public.dtf_payroll_settle(w,'2025-02-01','2025-02-02',170000,'cash',gen_random_uuid(),270000,100000,0,540);
 perform public.dtf_payroll_rate(w,'2025-02-01',90000);
 v:=public.dtf_payroll_preview(w,'2025-02-01','2025-02-02');assert (v->>'remaining')::bigint=0;
 v:=public.dtf_payroll_cost_report('2025-02-01','2025-02-02');assert (v->>'gross')::bigint=270000;assert (v->>'advances')::bigint=100000;assert (v->>'pending')::int=0;
 perform set_config('request.jwt.claim.sub',w::text,true);
 begin perform public.dtf_payroll_cost_report('2025-02-01','2025-02-02');raise exception 'test failed';exception when others then if sqlerrm='test failed' then raise;end if;end;
 assert not has_function_privilege('anon','public.dtf_payroll_preview(uuid,date,date)','EXECUTE');
end$$;
rollback;

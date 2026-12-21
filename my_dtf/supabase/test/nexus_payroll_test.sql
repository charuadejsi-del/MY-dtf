begin;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
insert into public.dtf_attendance(user_id,work_date,clock_in,clock_out) values('00000000-0000-0000-0000-000000000002','2025-01-01','2025-01-01 08:00+01','2025-01-01 16:00+01'),('00000000-0000-0000-0000-000000000002','2025-01-01','2025-01-01 12:00+01','2025-01-01 15:00+01'),('00000000-0000-0000-0000-000000000002','2025-01-02','2025-01-02 08:00+01','2025-01-02 17:30+01');
do $$
declare w uuid:='00000000-0000-0000-0000-000000000002'; a uuid:='10000000-0000-0000-0000-000000000001';b uuid:='10000000-0000-0000-0000-000000000002';c uuid:='10000000-0000-0000-0000-000000000003';v jsonb;
begin
 perform public.dtf_payroll_rate(w,'2025-01-01',35000);perform public.dtf_payroll_rate(w,'2025-01-02',40000);
 perform public.dtf_payroll_advance(w,'2025-01-01',100000,'advance',a);perform public.dtf_payroll_advance(w,'2025-01-01',100000,'advance',a);
 v:=public.dtf_payroll_settle(w,'2025-01-01','2025-01-02',200000,'cash',b,660000,100000,0,1050);assert (v->>'remaining')::bigint=360000;
 assert public.dtf_payroll_settle(w,'2025-01-01','2025-01-02',200000,'cash',b,660000,100000,0,1050)=v;
 perform public.dtf_payroll_rate(w,'2025-01-01',50000);
 v:=public.dtf_payroll_settle(w,'2025-01-01','2025-01-02',360000,'cash',c,660000,100000,200000,1050);assert (v->>'remaining')::bigint=0;
 begin perform public.dtf_payroll_settle(w,'2025-01-01','2025-01-02',1,'cash',gen_random_uuid(),660000,100000,560000,1050);raise exception 'test failed';exception when others then if sqlerrm='test failed' then raise;end if;end;
 begin perform public.dtf_payroll_day(w,'2025-01-01',60,'test');raise exception 'test failed';exception when others then if sqlerrm='test failed' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',w::text,true);
 assert jsonb_array_length(public.dtf_payroll_my_slips())=2;
 begin perform public.dtf_payroll_state();raise exception 'test failed';exception when others then if sqlerrm='test failed' then raise;end if;end;
 assert not has_function_privilege('anon','public.dtf_payroll_state()','EXECUTE');
end$$;
rollback;

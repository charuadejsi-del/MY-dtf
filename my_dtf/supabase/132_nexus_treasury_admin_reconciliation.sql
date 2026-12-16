-- Administrative reconciliation of physically counted cash. Never overwrite balances or history.
create function public.dtf_treasury_adjust_balance(p_account text,p_expected bigint,p_actual bigint,p_reason text,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j nexus_treasury_private.journal; v bigint; why text:=trim(coalesce(p_reason,''));src text;dst text;ref text;
begin
 perform nexus_treasury_private.role_check(true);
 perform nexus_treasury_private.lock_ledger();
 perform nexus_treasury_private.require_ready();
 if p_account is null or p_account not in ('reception','vault1','vault2') or p_request is null or p_expected is null or p_actual is null or p_expected not between 0 and 100000000000000 or p_actual not between 0 and 100000000000000 or p_actual=p_expected or length(why) not between 3 and 450 then
 raise exception 'اختر الخزنة وأدخل الجرد الفعلي المختلف وسبب التصحيح';
 end if;
 src:=case when p_expected>p_actual then p_account end;
 dst:=case when p_actual>p_expected then p_account end;
 ref:='recount:'||p_account||':'||p_expected::text||':'||p_actual::text||':'||p_request::text;
 select * into j from nexus_treasury_private.journal where id=p_request;
 if found then
 return nexus_treasury_private.post(p_request,'variance',src,dst,abs(p_actual-p_expected),why,null,ref);
 end if;
 v:=nexus_treasury_private.balance(p_account);
 if v<>p_expected then raise exception 'تغير الرصيد منذ آخر تحديث — حدّث الخزنة وأعد الجرد';end if;
 return nexus_treasury_private.post(p_request,'variance',src,dst,abs(p_actual-p_expected),why,null,ref);
end$$;
revoke all on function public.dtf_treasury_adjust_balance(text,bigint,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.dtf_treasury_adjust_balance(text,bigint,bigint,text,uuid) to authenticated;
notify pgrst,'reload schema';
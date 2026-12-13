-- Allow an authorized treasury operator to close with declared differences and pending settlements.
alter table nexus_treasury_private.sessions add column if not exists closing_pending_count bigint check (closing_pending_count >= 0);
CREATE OR REPLACE FUNCTION nexus_treasury_private.close_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if old.closed_at is null and new.closed_at is not null then
  select count(*) into new.closing_pending_count from nexus_treasury_private.pending where resolved_at is null;
 end if;
 return new;
end$function$;
CREATE OR REPLACE FUNCTION public.dtf_treasury_close(p_session uuid, p_actual bigint, p_keep bigint, p_vault1 bigint, p_vault2 bigint, p_reason text, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r text;s nexus_treasury_private.sessions;e bigint;why text:=trim(coalesce(p_reason,''));
begin
 r:=nexus_treasury_private.role_check();perform nexus_treasury_private.lock_ledger();perform nexus_treasury_private.require_ready();
 if p_request is null or p_session is null or p_actual is null or p_keep is null or p_vault1 is null or p_vault2 is null
 or least(p_actual,p_keep,p_vault1,p_vault2)<0 or greatest(p_actual,p_keep,p_vault1,p_vault2)>100000000000000
 or p_actual<>p_keep+p_vault1+p_vault2 then raise exception 'توزيع المبلغ لا يطابق الجرد';end if;
 select * into s from nexus_treasury_private.sessions where id=p_session;
 if not found then raise exception 'جلسة غير موجودة';end if;
 if s.closed_at is not null then
  if (s.close_request,s.closed_by,s.closing_actual,s.retained,s.vault1,s.vault2,s.closing_reason) is distinct from
     (p_request,auth.uid(),p_actual,p_keep,p_vault1,p_vault2,why) then raise exception 'الجلسة مغلقة';end if;
  return to_jsonb(s);
 end if;
 -- Authorized treasury roles may close; the actual closer is recorded.
 e:=nexus_treasury_private.balance('reception');
 if e<>p_actual then
  if why='' then raise exception 'يرجى تسجيل سبب فرق الجرد قبل الإغلاق';end if;
  perform nexus_treasury_private.post(gen_random_uuid(),'variance',case when e>p_actual then 'reception' end,case when e<p_actual then 'reception' end,abs(e-p_actual),why,null,'close-variance:'||p_request);
 end if;
 if p_vault1>0 then perform nexus_treasury_private.post(gen_random_uuid(),'transfer','reception','vault1',p_vault1,'إغلاق الكونتوار',null,'close-v1:'||p_request);end if;
 if p_vault2>0 then perform nexus_treasury_private.post(gen_random_uuid(),'transfer','reception','vault2',p_vault2,'إغلاق الكونتوار',null,'close-v2:'||p_request);end if;
 update nexus_treasury_private.sessions set closed_at=clock_timestamp(),closed_by=auth.uid(),close_request=p_request,closing_expected=e,closing_actual=p_actual,retained=p_keep,vault1=p_vault1,vault2=p_vault2,closing_reason=why where id=p_session returning * into s;
 return to_jsonb(s);
end$function$;
revoke all on function nexus_treasury_private.close_check() from public,anon,authenticated;
revoke all on function public.dtf_treasury_close(uuid,bigint,bigint,bigint,bigint,text,uuid) from public,anon;
grant execute on function public.dtf_treasury_close(uuid,bigint,bigint,bigint,bigint,text,uuid) to authenticated;
notify pgrst,'reload schema';

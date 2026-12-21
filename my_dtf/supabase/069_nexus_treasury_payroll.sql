-- Link payroll and treasury in one transaction. Existing historical payroll is preserved.
create function nexus_treasury_private.payroll_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare k text;m text;
begin
 perform nexus_treasury_private.lock_ledger();
 if not exists(select 1 from nexus_treasury_private.config) then return new;end if;
 if tg_table_name='advances' then
  k:='payroll_advance';m:=new.method;
  if m='unknown' then raise exception 'حدد طريقة الدفع ومصدر المال';end if;
 else k:='payroll_payment';m:=new.snapshot->>'method';end if;
 if m='cash' and new.amount>0 and not exists(
  select 1 from nexus_treasury_private.journal j where j.id=new.id and j.kind=k and j.amount=new.amount and j.actor=new.actor and j.source_ref=k||':'||new.id::text
 ) then raise exception 'اختر الخزنة أو الكونتوار من واجهة الأجور الجديدة';end if;
 return new;
end$$;
create trigger nexus_treasury_advance_guard before insert on nexus_payroll_private.advances for each row execute function nexus_treasury_private.payroll_guard();
create trigger nexus_treasury_slip_guard before insert on nexus_payroll_private.slips for each row execute function nexus_treasury_private.payroll_guard();
create function public.dtf_treasury_payroll_advance(p_worker uuid,p_day date,p_amount bigint,p_note text,p_request uuid,p_method text,p_source text)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform nexus_treasury_private.role_check(true);
 perform nexus_treasury_private.lock_ledger();
 if p_method is null or p_method not in ('cash','transfer','other') then raise exception 'طريقة الدفع غير صالحة';end if;
 if not exists(select 1 from nexus_treasury_private.config) then
  if p_source is not null then raise exception 'هيئ الخزنات قبل تحديد مصدر المال';end if;
  perform public.dtf_payroll_advance_v2(p_worker,p_day,p_amount,p_note,p_request,p_method);return;
 end if;
 if p_method='cash' then
  perform nexus_treasury_private.require_ready();
  if p_source is null then raise exception 'اختر مصدر النقد';end if;
  if exists(select 1 from nexus_payroll_private.advances where id=p_request) and not exists(select 1 from nexus_treasury_private.journal where id=p_request) then raise exception 'التسبيق موجود في السجل التاريخي؛ لا تخصمه مجدداً';end if;
  if not exists(select 1 from nexus_treasury_private.journal where id=p_request) then
   if p_day is distinct from (clock_timestamp() at time zone 'Africa/Algiers')::date then raise exception 'التسبيق النقدي الجديد يسجل بتاريخ الدفع الفعلي اليوم';end if;
   if p_source='reception' then perform nexus_treasury_private.require_drawer();end if;
  end if;
  perform nexus_treasury_private.post(p_request,'payroll_advance',p_source,null,p_amount,'تسبيق عامل '||p_worker::text,null,'payroll_advance:'||p_request::text);
 elsif p_source is not null then raise exception 'الدفع غير النقدي لا يخصم من الخزنات';end if;
 perform public.dtf_payroll_advance_v2(p_worker,p_day,p_amount,p_note,p_request,p_method);
end$$;
create function public.dtf_treasury_payroll_settle(p_worker uuid,p_from date,p_to date,p_amount bigint,p_method text,p_request uuid,p_expected_gross bigint,p_expected_advance bigint,p_expected_paid bigint,p_expected_minutes integer,p_source text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s jsonb;
begin
 perform nexus_treasury_private.role_check(true);
 perform nexus_treasury_private.lock_ledger();
 if p_method is null or p_method not in ('cash','transfer','other') then raise exception 'طريقة الدفع غير صالحة';end if;
 if not exists(select 1 from nexus_treasury_private.config) then
  if p_source is not null then raise exception 'هيئ الخزنات قبل تحديد مصدر المال';end if;
  return public.dtf_payroll_settle(p_worker,p_from,p_to,p_amount,p_method,p_request,p_expected_gross,p_expected_advance,p_expected_paid,p_expected_minutes);
 end if;
 if p_method='cash' and p_amount>0 then
  perform nexus_treasury_private.require_ready();
  if p_source is null then raise exception 'اختر مصدر النقد';end if;
  if exists(select 1 from nexus_payroll_private.slips where id=p_request) and not exists(select 1 from nexus_treasury_private.journal where id=p_request) then raise exception 'الكشف موجود في السجل التاريخي؛ لا تخصمه مجدداً';end if;
  if p_source='reception' and not exists(select 1 from nexus_treasury_private.journal where id=p_request) then perform nexus_treasury_private.require_drawer();end if;
  perform nexus_treasury_private.post(p_request,'payroll_payment',p_source,null,p_amount,'تسديد أجر عامل '||p_worker::text,null,'payroll_payment:'||p_request::text);
 elsif p_source is not null then raise exception 'لا يوجد مبلغ نقدي يخصم من الخزنات';end if;
 s:=public.dtf_payroll_settle(p_worker,p_from,p_to,p_amount,p_method,p_request,p_expected_gross,p_expected_advance,p_expected_paid,p_expected_minutes);
 return s;
end$$;
create function public.dtf_treasury_payroll_batch(p_items jsonb,p_source text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare x jsonb;result jsonb:='[]'::jsonb;
begin
 perform nexus_treasury_private.role_check(true);perform nexus_treasury_private.lock_ledger();
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 50 then raise exception 'اختر من عامل إلى 50 عاملاً';end if;
 if (select count(*) from jsonb_array_elements(p_items) v)<>(select count(distinct v->>'worker') from jsonb_array_elements(p_items) v) then raise exception 'عامل مكرر';end if;
 for x in select v from jsonb_array_elements(p_items) v order by v->>'worker' loop
  result:=result||jsonb_build_array(public.dtf_treasury_payroll_settle((x->>'worker')::uuid,(x->>'from')::date,(x->>'to')::date,(x->>'amount')::bigint,x->>'method',(x->>'request')::uuid,(x->>'gross')::bigint,(x->>'advance')::bigint,(x->>'paid')::bigint,(x->>'minutes')::integer,case when x->>'method'='cash' and (x->>'amount')::bigint>0 then p_source end));
 end loop;
 return result;
end$$;
revoke all on function nexus_treasury_private.payroll_guard() from public,anon,authenticated;
revoke all on function public.dtf_treasury_payroll_advance(uuid,date,bigint,text,uuid,text,text),public.dtf_treasury_payroll_settle(uuid,date,date,bigint,text,uuid,bigint,bigint,bigint,integer,text),public.dtf_treasury_payroll_batch(jsonb,text) from public,anon,authenticated;
grant execute on function public.dtf_treasury_payroll_advance(uuid,date,bigint,text,uuid,text,text),public.dtf_treasury_payroll_settle(uuid,date,date,bigint,text,uuid,bigint,bigint,bigint,integer,text),public.dtf_treasury_payroll_batch(jsonb,text) to authenticated;
notify pgrst,'reload schema';

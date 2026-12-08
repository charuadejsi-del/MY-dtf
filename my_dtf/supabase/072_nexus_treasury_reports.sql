-- Treasury X reports and correction entries. Never edit an original journal entry.
create function public.dtf_treasury_reverse(p_entry uuid,p_reason text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j nexus_treasury_private.journal;k text;
begin
 perform nexus_treasury_private.role_check(true);perform nexus_treasury_private.lock_ledger();perform nexus_treasury_private.require_ready();
 if p_entry is null or p_request is null or length(trim(coalesce(p_reason,''))) not between 1 and 450 then raise exception 'سبب التصحيح إجباري';end if;
 select * into j from nexus_treasury_private.journal where id=p_entry;
 if not found or j.kind not in ('expense','deposit','withdrawal','transfer') or j.source_ref is not null then raise exception 'لا يمكن عكس عملية مرتبطة بسجل آخر؛ صحح المصدر الأصلي';end if;
 k:=case j.kind when 'transfer' then 'transfer' when 'deposit' then 'withdrawal' else 'deposit' end;
 if not exists(select 1 from nexus_treasury_private.journal where id=p_request) and 'reception' in (j.source,j.destination) then perform nexus_treasury_private.require_drawer();end if;
 return nexus_treasury_private.post(p_request,k,j.destination,j.source,j.amount,'تصحيح: '||trim(p_reason),null,'reverse:'||p_entry::text);
end$$;
create function public.dtf_treasury_period(p_from date,p_to date,p_before bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;rows jsonb;next_seq bigint;
begin
 perform nexus_treasury_private.role_check(true);
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 with j as (
  select x.*, (x.at at time zone 'Africa/Algiers')::date d,
    coalesce((select y.kind from nexus_treasury_private.journal y where x.source_ref='reverse:'||y.id::text),'') original_kind
  from nexus_treasury_private.journal x where x.at >= p_from::timestamp at time zone 'Africa/Algiers' and x.at < (p_to+1)::timestamp at time zone 'Africa/Algiers'
 ), daily as (
  select d as day,coalesce(sum(case when kind='expense' then amount when original_kind='expense' then -amount else 0 end),0) direct_expense,
   coalesce(sum(amount) filter(where source is null and kind<>'opening'),0) income,
   coalesce(sum(amount) filter(where destination is null),0) outflow,
   coalesce(sum(amount) filter(where kind='transfer'),0) transfers from j group by d
 )
 select jsonb_build_object('from',p_from,'to',p_to,'directExpense',coalesce(sum(direct_expense),0),'income',coalesce(sum(income),0),'outflow',coalesce(sum(outflow),0),'transfers',coalesce(sum(transfers),0),
 'days',coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily),'[]'::jsonb)) into result from daily;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.seq desc),'[]'::jsonb),min(q.seq) into rows,next_seq from (
  select x.*,coalesce((select full_name from public.dtf_profiles where id=x.actor),'—') actor_name,
   case when x.source is not null then (select coalesce(sum(case when destination=x.source then amount else 0 end),0)-coalesce(sum(case when source=x.source then amount else 0 end),0) from nexus_treasury_private.journal h where h.seq<x.seq) end source_before,
   case when x.destination is not null then (select coalesce(sum(case when destination=x.destination then amount else 0 end),0)-coalesce(sum(case when source=x.destination then amount else 0 end),0) from nexus_treasury_private.journal h where h.seq<x.seq) end destination_before
  from nexus_treasury_private.journal x where x.at >= p_from::timestamp at time zone 'Africa/Algiers' and x.at < (p_to+1)::timestamp at time zone 'Africa/Algiers' and (p_before is null or x.seq<p_before) order by x.seq desc limit 200
 ) q;
 return result||jsonb_build_object('movements',rows,'nextBefore',case when jsonb_array_length(rows)=200 then next_seq end);
end$$;
revoke all on function public.dtf_treasury_reverse(uuid,text,uuid),public.dtf_treasury_period(date,date,bigint) from public,anon,authenticated;
grant execute on function public.dtf_treasury_reverse(uuid,text,uuid),public.dtf_treasury_period(date,date,bigint) to authenticated;
notify pgrst,'reload schema';

-- Only direct operating expenses are additional profit costs; internal transfers,
-- supplier settlements, owner withdrawals and payroll are deliberately excluded.
create function public.dtf_treasury_expense_days(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform nexus_treasury_private.role_check(true);
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 with expenses as (
 select (x.at at time zone 'Africa/Algiers')::date as day,
 case when x.kind='expense' then x.amount else -x.amount end amount
 from nexus_treasury_private.journal x
 where x.at>=p_from::timestamp at time zone 'Africa/Algiers' and x.at<(p_to+1)::timestamp at time zone 'Africa/Algiers'
 and (x.kind='expense' or exists(select 1 from nexus_treasury_private.journal y where y.kind='expense' and x.source_ref='reverse:'||y.id::text))
 ), daily as (select day,sum(amount) amount from expenses group by day)
 select coalesce(jsonb_agg(to_jsonb(daily) order by day),'[]'::jsonb) into result from daily;
 return result;
end$$;
revoke all on function public.dtf_treasury_expense_days(date,date) from public,anon,authenticated;
grant execute on function public.dtf_treasury_expense_days(date,date) to authenticated;
notify pgrst,'reload schema';

-- Explicit cashbox: no inferred opening balance, no duplicate payroll entries,
-- classify existing receipts/supplier/courier records once without rewriting them.
create schema nexus_cash_private;
revoke all on schema nexus_cash_private from public,anon,authenticated;
create table nexus_cash_private.opening(singleton boolean primary key default true check(singleton),day date not null,amount bigint not null check(amount>=0),request uuid not null unique,actor uuid not null,at timestamptz not null default now());
create table nexus_cash_private.manual(id uuid primary key,day date not null,direction text not null check(direction in ('in','out')),amount bigint not null check(amount>0),note text not null,actor uuid not null,at timestamptz not null default now());
create table nexus_cash_private.classified(kind text not null check(kind in ('customer','courier','supplier')),source_id bigint not null,day date not null,method text not null check(method in ('cash','transfer','other')),amount bigint not null check(amount>0),actor uuid not null,at timestamptz not null default now(),primary key(kind,source_id));
alter table nexus_cash_private.opening enable row level security;
alter table nexus_cash_private.manual enable row level security;
alter table nexus_cash_private.classified enable row level security;
revoke all on all tables in schema nexus_cash_private from public,anon,authenticated;
create function nexus_cash_private.validate_day(d date) returns void language plpgsql stable security definer set search_path='' as $$
begin
 perform nexus_payroll_private.require_admin();
 if d is null or d>(now() at time zone 'Africa/Algiers')::date or not exists(select 1 from nexus_cash_private.opening o where d>=o.day) then raise exception 'حدد تاريخاً بعد افتتاح الصندوق';end if;
end$$;
create function public.dtf_cashbox_open(p_day date,p_amount bigint,p_request uuid) returns void language plpgsql security definer set search_path='' as $$
declare o nexus_cash_private.opening;
begin
 perform nexus_payroll_private.require_admin();
 if p_day is null or p_day>(now() at time zone 'Africa/Algiers')::date or p_amount is null or p_amount not between 0 and 100000000000000 or p_request is null then raise exception 'الرصيد الافتتاحي غير صالح';end if;
 insert into nexus_cash_private.opening(day,amount,request,actor) values(p_day,p_amount,p_request,auth.uid()) on conflict(singleton) do nothing;
 select * into o from nexus_cash_private.opening;
 if o.request<>p_request or o.day<>p_day or o.amount<>p_amount then raise exception 'الصندوق مفتوح بالفعل؛ استخدم حركة تصحيح موثقة';end if;
end$$;
create function public.dtf_cashbox_manual(p_day date,p_direction text,p_amount bigint,p_note text,p_request uuid) returns void language plpgsql security definer set search_path='' as $$
declare m nexus_cash_private.manual;
begin
 perform nexus_cash_private.validate_day(p_day);
 if p_direction is null or p_direction not in ('in','out') or p_amount is null or p_amount not between 1 and 100000000000 or length(trim(coalesce(p_note,''))) not between 1 and 250 or p_request is null then raise exception 'حركة نقدية غير صالحة';end if;
 insert into nexus_cash_private.manual(id,day,direction,amount,note,actor) values(p_request,p_day,p_direction,p_amount,trim(p_note),auth.uid()) on conflict(id) do nothing;
 select * into m from nexus_cash_private.manual where id=p_request;
 if (m.day,m.direction,m.amount,m.note) is distinct from (p_day,p_direction,p_amount,trim(p_note)) then raise exception 'رقم العملية مستخدم';end if;
end$$;
-- These sources do not necessarily represent physical cash in the same drawer.
-- Administration explicitly classifies them; payroll cash is already automatic.
create function nexus_cash_private.sources(a date,b date) returns table(kind text,source_id bigint,day date,amount bigint,description text) language sql stable security definer set search_path='' as $$
 select 'customer',p.id,(p.created_at at time zone 'Africa/Algiers')::date,round(p.amount*100)::bigint,'دفعة زبون'
 from public.dtf_payments p join public.dtf_profiles u on u.id=p.received_by
 where p.method='cash' and u.role::text in ('admin','manager','counter') and (p.created_at at time zone 'Africa/Algiers')::date between a and b
 union all
 select 'courier',s.id,(s.created_at at time zone 'Africa/Algiers')::date,round(s.amount*100)::bigint,'استلام من موزع'
 from public.dtf_courier_settlements s where (s.created_at at time zone 'Africa/Algiers')::date between a and b
 union all
 select 'supplier',s.id,(s.created_at at time zone 'Africa/Algiers')::date,round(s.amount*100)::bigint,'دفعة مورد'
 from public.dtf_supplier_payments s where (s.created_at at time zone 'Africa/Algiers')::date between a and b
$$;
create function public.dtf_cashbox_classify(p_kind text,p_source_id bigint,p_day date,p_method text) returns void language plpgsql security definer set search_path='' as $$
declare c nexus_cash_private.classified;v bigint;start_day date;
begin
 perform nexus_cash_private.validate_day(p_day);
 if p_kind is null or p_kind not in ('customer','courier','supplier') or p_source_id is null or p_method is null or p_method not in ('cash','transfer','other') then raise exception 'مصدر غير صالح';end if;
 select * into c from nexus_cash_private.classified where kind=p_kind and source_id=p_source_id;
 if found then
  if (c.day,c.method) is distinct from (p_day,p_method) then raise exception 'تم تصنيف هذه العملية مسبقاً';end if;return;
 end if;
 select day into start_day from nexus_cash_private.opening;
 select s.amount into v from nexus_cash_private.sources(start_day,(now() at time zone 'Africa/Algiers')::date) s where s.kind=p_kind and s.source_id=p_source_id;
 if v is null or v<=0 then raise exception 'المصدر غير متاح أو خارج فترة الصندوق';end if;
 insert into nexus_cash_private.classified(kind,source_id,day,method,amount,actor) values(p_kind,p_source_id,p_day,p_method,v,auth.uid()) on conflict(kind,source_id) do nothing;
 select * into c from nexus_cash_private.classified where kind=p_kind and source_id=p_source_id;
 if (c.day,c.method,c.amount) is distinct from (p_day,p_method,v) then raise exception 'تم تصنيف هذه العملية مسبقاً';end if;
end$$;
create function public.dtf_cashbox_report(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o nexus_cash_private.opening;result jsonb;a date;pending jsonb;pending_count bigint;
begin
 perform nexus_payroll_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 select * into o from nexus_cash_private.opening;
 if not found then return jsonb_build_object('configured',false);end if;
 a:=greatest(p_from,o.day);
 if p_to<o.day then return jsonb_build_object('configured',true,'openingDay',o.day,'opening',o.amount,'beforeOpening',true);end if;
 with ledger as (
  select id::text as id,day,direction,amount,'manual'::text kind,note description from nexus_cash_private.manual where day between o.day and p_to
  union all
  select kind||':'||source_id,day,case when kind='supplier' then 'out' else 'in' end,amount,kind,case kind when 'customer' then 'دفعة زبون' when 'courier' then 'استلام من موزع' else 'دفعة مورد' end from nexus_cash_private.classified where method='cash' and day between o.day and p_to
  union all
  select id::text,day,'out',amount,'payroll_advance','تسبيق عامل' from nexus_payroll_private.advances where method='cash' and day between o.day and p_to
  union all
  select id::text,(at at time zone 'Africa/Algiers')::date,'out',amount,'payroll_payment','تسديد أجر' from nexus_payroll_private.slips where snapshot->>'method'='cash' and amount>0 and (at at time zone 'Africa/Algiers')::date between o.day and p_to
 ), sums as (
  select coalesce(sum(case when direction='in' then amount else -amount end) filter(where day<a),0) previous,
   coalesce(sum(amount) filter(where day>=a and direction='in'),0) income,
   coalesce(sum(amount) filter(where day>=a and direction='out'),0) outflow,
   coalesce(sum(amount) filter(where day>=a and kind in ('payroll_advance','payroll_payment')),0) payroll,
   count(*) filter(where day>=a) entries from ledger
 )
 select jsonb_build_object('configured',true,'openingDay',o.day,'opening',o.amount,'from',a,'to',p_to,'balanceBefore',o.amount+s.previous,'income',s.income,'outflow',s.outflow,'payrollOut',s.payroll,'closing',o.amount+s.previous+s.income-s.outflow,'entries',s.entries,
  'movements',coalesce((select jsonb_agg(to_jsonb(q) order by q.day desc,q.id) from (select * from ledger where day>=a order by day desc,id limit 200)q),'[]'::jsonb)) into result from sums s;
 with outstanding as (select s.* from nexus_cash_private.sources(o.day,p_to)s where not exists(select 1 from nexus_cash_private.classified c where c.kind=s.kind and c.source_id=s.source_id))
 select coalesce((select jsonb_agg(to_jsonb(q) order by q.day desc,q.kind,q.source_id) from (select * from outstanding order by day desc,kind,source_id limit 100)q),'[]'::jsonb),(select count(*) from outstanding) into pending,pending_count;
 return result||jsonb_build_object('pending',pending,'pendingCount',pending_count);
end$$;
revoke all on all functions in schema nexus_cash_private from public,anon,authenticated;
revoke all on function public.dtf_cashbox_open(date,bigint,uuid),public.dtf_cashbox_manual(date,text,bigint,text,uuid),public.dtf_cashbox_classify(text,bigint,date,text),public.dtf_cashbox_report(date,date) from public,anon,authenticated;
grant execute on function public.dtf_cashbox_open(date,bigint,uuid),public.dtf_cashbox_manual(date,text,bigint,text,uuid),public.dtf_cashbox_classify(text,bigint,date,text),public.dtf_cashbox_report(date,date) to authenticated;
notify pgrst,'reload schema';

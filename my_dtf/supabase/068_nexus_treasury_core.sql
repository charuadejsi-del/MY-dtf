-- Treasury X phase 1. Explicit cutover, immutable journal and daily drawer sessions.
-- No historical cashbox/payroll entries are copied or deleted. No PrintExp dependencies.
create schema nexus_treasury_private;
revoke all on schema nexus_treasury_private from public,anon,authenticated;
create table nexus_treasury_private.config(
 singleton boolean primary key default true check(singleton),
 started_at timestamptz not null default clock_timestamp(),
 actor uuid not null, request uuid not null unique,
 counter_expense_limit bigint check(counter_expense_limit is null or counter_expense_limit>0)
);
create table nexus_treasury_private.accounts(
 code text primary key check(code in ('reception','vault1','vault2')),
 label text not null
);
insert into nexus_treasury_private.accounts values ('reception','Caisse Réception'),('vault1','Coffre-fort 01'),('vault2','Coffre-fort 02');
create table nexus_treasury_private.journal(
 id uuid primary key, seq bigint generated always as identity unique,
 at timestamptz not null default clock_timestamp(), actor uuid not null,
 kind text not null check(kind in ('opening','transfer','expense','withdrawal','deposit','variance','payroll_payment','payroll_advance','customer','supplier','courier')),
 source text references nexus_treasury_private.accounts(code), destination text references nexus_treasury_private.accounts(code),
 amount bigint not null check(amount>0 and amount<=100000000000000),
 reason text not null check(length(trim(reason)) between 1 and 500),
 category text, source_ref text unique,
 check(source is not null or destination is not null),
 check(source is distinct from destination),
 check((kind='transfer')=(source is not null and destination is not null))
);
create table nexus_treasury_private.sessions(
 id uuid primary key, day date not null,
 opened_at timestamptz not null default clock_timestamp(), opened_by uuid not null,
 opening_expected bigint not null, opening_actual bigint not null, opening_reason text not null,
 closed_at timestamptz, closed_by uuid, close_request uuid unique,
 closing_expected bigint, closing_actual bigint, retained bigint, vault1 bigint, vault2 bigint, closing_reason text,
 check(opening_actual>=0),
 check(closing_actual is null or closing_actual>=0),
 check(retained is null or retained>=0),
 check(vault1 is null or vault1>=0),check(vault2 is null or vault2>=0),
 check(closed_at is null or (closing_actual=retained+vault1+vault2))
);
create unique index nexus_treasury_one_open on nexus_treasury_private.sessions((true)) where closed_at is null;
create index nexus_treasury_journal_source on nexus_treasury_private.journal(source);
create index nexus_treasury_journal_dest on nexus_treasury_private.journal(destination);
alter table nexus_treasury_private.config enable row level security;
alter table nexus_treasury_private.accounts enable row level security;
alter table nexus_treasury_private.journal enable row level security;
alter table nexus_treasury_private.sessions enable row level security;
revoke all on all tables in schema nexus_treasury_private from public,anon,authenticated;
revoke all on all sequences in schema nexus_treasury_private from public,anon,authenticated;

create function nexus_treasury_private.role_check(admin_only boolean default false) returns text
language plpgsql stable security definer set search_path='' as $$
declare r text:=public.dtf_my_role()::text;
begin
 if auth.uid() is null or r is null or (admin_only and r<>'admin') or r not in ('admin','counter') then
 raise exception 'غير مسموح' using errcode='42501';end if;
 return r;
end$$;
create function nexus_treasury_private.lock_ledger() returns void language sql security definer set search_path='' as $$
 select pg_catalog.pg_advisory_xact_lock(73006801)
$$;
create function nexus_treasury_private.balance(a text) returns bigint language sql stable security definer set search_path='' as $$
 select coalesce(sum(case when destination=a then amount else 0 end),0)::bigint-coalesce(sum(case when source=a then amount else 0 end),0)::bigint
 from nexus_treasury_private.journal where source=a or destination=a
$$;
create function nexus_treasury_private.require_ready() returns void language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from nexus_treasury_private.config) then raise exception 'يجب جرد وتهيئة الخزائن أولاً';end if;
end$$;
create function nexus_treasury_private.require_drawer() returns void language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from nexus_treasury_private.sessions where closed_at is null and day=(clock_timestamp() at time zone 'Africa/Algiers')::date) then
 raise exception 'افتح صندوق الكونتوار لهذا اليوم أو أغلق الجلسة السابقة أولاً';end if;
end$$;
-- All callers serialize before checking balances. A replay returns the original immutable entry.
create function nexus_treasury_private.post(p_id uuid,p_kind text,p_source text,p_destination text,p_amount bigint,p_reason text,p_category text default null,p_ref text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j nexus_treasury_private.journal;
begin
 perform nexus_treasury_private.lock_ledger();
 if auth.uid() is null or p_id is null or p_amount is null or p_amount not between 1 and 100000000000000
 or length(trim(coalesce(p_reason,''))) not between 1 and 500 or (p_source is null and p_destination is null)
 or p_source is not distinct from p_destination then raise exception 'حركة مالية غير صالحة';end if;
 select * into j from nexus_treasury_private.journal where id=p_id;
 if found then
  if (j.actor,j.kind,j.source,j.destination,j.amount,j.reason,j.category,j.source_ref) is distinct from
     (auth.uid(),p_kind,p_source,p_destination,p_amount,trim(p_reason),p_category,p_ref) then raise exception 'رقم العملية مستخدم';end if;
  return to_jsonb(j);
 end if;
 if p_source is not null and nexus_treasury_private.balance(p_source)<p_amount then raise exception 'الرصيد غير كافٍ';end if;
 insert into nexus_treasury_private.journal(id,actor,kind,source,destination,amount,reason,category,source_ref)
 values(p_id,auth.uid(),p_kind,p_source,p_destination,p_amount,trim(p_reason),p_category,p_ref) returning * into j;
 return to_jsonb(j);
end$$;

-- The first actual count is a cutover, not income. Existing historical cashbox is preserved.
create function public.dtf_treasury_initialize(p_reception bigint,p_vault1 bigint,p_vault2 bigint,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c nexus_treasury_private.config; a text;v bigint;idx integer:=0;
begin
 perform nexus_treasury_private.role_check(true);perform nexus_treasury_private.lock_ledger();
 if p_request is null or p_reception is null or p_vault1 is null or p_vault2 is null or
 least(p_reception,p_vault1,p_vault2)<0 or greatest(p_reception,p_vault1,p_vault2)>100000000000000 then raise exception 'أرصدة افتتاحية غير صالحة';end if;
 select * into c from nexus_treasury_private.config;
 if found then
  if c.request<>p_request or c.actor<>auth.uid() or
  p_reception<>coalesce((select amount from nexus_treasury_private.journal where kind='opening' and destination='reception'),0) or
  p_vault1<>coalesce((select amount from nexus_treasury_private.journal where kind='opening' and destination='vault1'),0) or
  p_vault2<>coalesce((select amount from nexus_treasury_private.journal where kind='opening' and destination='vault2'),0) then raise exception 'الخزائن مهيأة بالفعل';end if;
  return to_jsonb(c);
 end if;
 insert into nexus_treasury_private.config(actor,request) values(auth.uid(),p_request) returning * into c;
 for a,v in select * from (values('reception',p_reception),('vault1',p_vault1),('vault2',p_vault2)) x loop
  if v>0 then perform nexus_treasury_private.post(gen_random_uuid(),'opening',null,a,v,'الجرد الافتتاحي',null,'opening:'||a);end if;
 end loop;
 return to_jsonb(c);
end$$;
create function public.dtf_treasury_open(p_actual bigint,p_reason text,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r text;s nexus_treasury_private.sessions;e bigint;d date:=(clock_timestamp() at time zone 'Africa/Algiers')::date;
begin
 r:=nexus_treasury_private.role_check();perform nexus_treasury_private.lock_ledger();perform nexus_treasury_private.require_ready();
 if p_request is null or p_actual is null or p_actual not between 0 and 100000000000000 then raise exception 'الجرد غير صالح';end if;
 select * into s from nexus_treasury_private.sessions where id=p_request;
 if found then
  if s.opened_by<>auth.uid() or s.opening_actual<>p_actual or s.opening_reason<>trim(coalesce(p_reason,'')) then raise exception 'رقم العملية مستخدم';end if;return to_jsonb(s);end if;
 if exists(select 1 from nexus_treasury_private.sessions where closed_at is null) then raise exception 'الكونتوار مفتوح بالفعل';end if;
 e:=nexus_treasury_private.balance('reception');
 if e<>p_actual then
  if r<>'admin' or length(trim(coalesce(p_reason,'')))=0 then raise exception 'فارق الجرد يحتاج موافقة المدير وسبباً';end if;
  perform nexus_treasury_private.post(gen_random_uuid(),'variance',case when e>p_actual then 'reception' end,case when e<p_actual then 'reception' end,abs(e-p_actual),p_reason,null,'open:'||p_request);
 end if;
 insert into nexus_treasury_private.sessions(id,day,opened_by,opening_expected,opening_actual,opening_reason)
 values(p_request,d,auth.uid(),e,p_actual,trim(coalesce(p_reason,''))) returning * into s;
 return to_jsonb(s);
end$$;
create function public.dtf_treasury_close(p_session uuid,p_actual bigint,p_keep bigint,p_vault1 bigint,p_vault2 bigint,p_reason text,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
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
     (p_request,auth.uid(),p_actual,p_keep,p_vault1,p_vault2,why) then raise exception 'الجلسة مغلقة';end if;return to_jsonb(s);
 end if;
 if r<>'admin' and s.opened_by<>auth.uid() then raise exception 'فقط فاتح الصندوق أو المدير يغلق الجلسة';end if;
 e:=nexus_treasury_private.balance('reception');
 if e<>p_actual then
  if r<>'admin' or why='' then raise exception 'فارق الجرد يحتاج موافقة المدير وسبباً';end if;
  perform nexus_treasury_private.post(gen_random_uuid(),'variance',case when e>p_actual then 'reception' end,case when e<p_actual then 'reception' end,abs(e-p_actual),why,null,'close-variance:'||p_request);
 end if;
 if p_vault1>0 then perform nexus_treasury_private.post(gen_random_uuid(),'transfer','reception','vault1',p_vault1,'إغلاق الكونتوار',null,'close-v1:'||p_request);end if;
 if p_vault2>0 then perform nexus_treasury_private.post(gen_random_uuid(),'transfer','reception','vault2',p_vault2,'إغلاق الكونتوار',null,'close-v2:'||p_request);end if;
 update nexus_treasury_private.sessions set closed_at=clock_timestamp(),closed_by=auth.uid(),close_request=p_request,closing_expected=e,closing_actual=p_actual,retained=p_keep,vault1=p_vault1,vault2=p_vault2,closing_reason=why where id=p_session returning * into s;
 return to_jsonb(s);
end$$;
-- Direct workshop expenses are distinct from owner withdrawals and internal transfers.
create function public.dtf_treasury_move(p_kind text,p_source text,p_destination text,p_amount bigint,p_reason text,p_category text,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r text;cap bigint;j nexus_treasury_private.journal;
begin
 r:=nexus_treasury_private.role_check();perform nexus_treasury_private.lock_ledger();perform nexus_treasury_private.require_ready();
 if p_kind is null or p_kind not in ('transfer','expense','withdrawal','deposit') then raise exception 'نوع الحركة غير صالح';end if;
 if (p_kind='transfer' and (p_source is null or p_destination is null)) or
 (p_kind in ('expense','withdrawal') and (p_source is null or p_destination is not null)) or
 (p_kind='deposit' and (p_source is not null or p_destination is null)) then raise exception 'حدد مصدر ووجهة المال';end if;
 if p_kind='expense' and (p_category is null or p_category not in ('cleaning','maintenance','parts','packaging','transport','utilities','food','other')) then raise exception 'حدد فئة المصروف';end if;
 if p_kind<>'expense' and p_category is not null then raise exception 'الفئة للمصروف فقط';end if;
 if r<>'admin' and (p_kind<>'expense' or p_source is distinct from 'reception') then raise exception 'العملية خاصة بالمدير' using errcode='42501';end if;
 select * into j from nexus_treasury_private.journal where id=p_request;
 if found then return nexus_treasury_private.post(p_request,p_kind,p_source,p_destination,p_amount,p_reason,p_category,null);end if;
 if 'reception' in (p_source,p_destination) then perform nexus_treasury_private.require_drawer();end if;
 select counter_expense_limit into cap from nexus_treasury_private.config;
 if r='counter' and cap is not null and p_amount>cap then raise exception 'المصروف يحتاج موافقة المدير';end if;
 return nexus_treasury_private.post(p_request,p_kind,p_source,p_destination,p_amount,p_reason,p_category,null);
end$$;
create function public.dtf_treasury_expense_limit(p_limit bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 perform nexus_treasury_private.role_check(true);perform nexus_treasury_private.lock_ledger();perform nexus_treasury_private.require_ready();
 if p_limit is not null and p_limit not between 1 and 100000000000000 then raise exception 'السقف غير صالح';end if;
 update nexus_treasury_private.config set counter_expense_limit=p_limit;
end$$;
create function public.dtf_treasury_report() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r text; a jsonb;j jsonb;s jsonb;cfg nexus_treasury_private.config;
begin
 r:=nexus_treasury_private.role_check();
 select * into cfg from nexus_treasury_private.config;
 if not found then return jsonb_build_object('configured',false,'role',r);end if;
 select coalesce(jsonb_agg(jsonb_build_object('code',x.code,'label',x.label,'balance',nexus_treasury_private.balance(x.code)) order by x.code),'[]'::jsonb) into a
 from nexus_treasury_private.accounts x where r='admin' or x.code='reception';
 select coalesce(jsonb_agg(to_jsonb(q) order by q.seq desc),'[]'::jsonb) into j from
 (select x.* from nexus_treasury_private.journal x where r='admin' or x.source='reception' or x.destination='reception' order by seq desc limit 200) q;
 select to_jsonb(x) into s from nexus_treasury_private.sessions x where closed_at is null;
 return jsonb_build_object('configured',true,'role',r,'accounts',a,'movements',j,'session',s,'startedAt',cfg.started_at,'expenseLimit',cfg.counter_expense_limit,
 'sessions',coalesce((select jsonb_agg(to_jsonb(t) order by opened_at desc) from (select * from nexus_treasury_private.sessions order by opened_at desc limit 30)t),'[]'::jsonb));
end$$;
revoke all on all functions in schema nexus_treasury_private from public,anon,authenticated;
revoke all on function public.dtf_treasury_initialize(bigint,bigint,bigint,uuid),public.dtf_treasury_open(bigint,text,uuid),public.dtf_treasury_close(uuid,bigint,bigint,bigint,bigint,text,uuid),public.dtf_treasury_move(text,text,text,bigint,text,text,uuid),public.dtf_treasury_expense_limit(bigint),public.dtf_treasury_report() from public,anon,authenticated;
grant execute on function public.dtf_treasury_initialize(bigint,bigint,bigint,uuid),public.dtf_treasury_open(bigint,text,uuid),public.dtf_treasury_close(uuid,bigint,bigint,bigint,bigint,text,uuid),public.dtf_treasury_move(text,text,text,bigint,text,text,uuid),public.dtf_treasury_expense_limit(bigint),public.dtf_treasury_report() to authenticated;
notify pgrst,'reload schema';

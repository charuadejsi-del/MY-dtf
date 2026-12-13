create schema if not exists nexus_drawer_private;
revoke all on schema nexus_drawer_private from public,anon,authenticated;
create table if not exists nexus_drawer_private.config(id boolean primary key default true check(id),rules jsonb not null default '{"enabled":true,"payment":true,"expense":true,"refund":true,"open":true,"close":true,"manual":true}'::jsonb,updated_at timestamptz not null default now(),updated_by uuid);
insert into nexus_drawer_private.config(id) values(true) on conflict do nothing;
create table if not exists nexus_drawer_private.events(id uuid primary key,actor uuid not null,actor_name text not null,at timestamptz not null default clock_timestamp(),kind text not null check(kind in ('payment','expense','refund','open','close','manual','test')),ref text not null unique,amount bigint check(amount is null or amount>=0),reason text not null check(length(reason) between 1 and 500),port text not null check(port ~ '^COM[1-9][0-9]{0,2}$'),state text not null default 'reserved' check(state in ('reserved','sent','failed')),finished_at timestamptz,detail text);
create index if not exists nexus_drawer_events_at on nexus_drawer_private.events(at desc);
create index if not exists nexus_drawer_events_actor_at on nexus_drawer_private.events(actor,at desc);
alter table nexus_drawer_private.config enable row level security;
alter table nexus_drawer_private.events enable row level security;
revoke all on all tables in schema nexus_drawer_private from public,anon,authenticated;
create or replace function public.dtf_drawer_settings() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r text;c nexus_drawer_private.config;
begin r:=nexus_treasury_private.role_check();select * into strict c from nexus_drawer_private.config where id;return jsonb_build_object('role',r,'rules',c.rules,'updated_at',c.updated_at);end$$;
create or replace function public.dtf_drawer_set_rules(p_rules jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare k text;n jsonb;
begin perform nexus_treasury_private.role_check(true);
 if p_rules is null or jsonb_typeof(p_rules)<>'object' then raise exception 'إعدادات غير صالحة';end if;
 foreach k in array array['enabled','payment','expense','refund','open','close','manual'] loop if jsonb_typeof(p_rules->k) is distinct from 'boolean' then raise exception 'إعدادات غير صالحة';end if;end loop;
 if (select count(*) from jsonb_object_keys(p_rules))<>7 then raise exception 'إعدادات غير صالحة';end if;
 update nexus_drawer_private.config set rules=p_rules,updated_at=clock_timestamp(),updated_by=auth.uid() where id returning rules into n;return n;
end$$;
create or replace function public.dtf_drawer_reserve(p_id uuid,p_kind text,p_ref uuid,p_reason text,p_port text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r text;rules jsonb;k text:=p_kind;ref text;a bigint;why text:=trim(coalesce(p_reason,''));label text;j nexus_treasury_private.journal;q nexus_treasury_private.requests;s nexus_treasury_private.sessions;pay_id bigint;
begin
 r:=nexus_treasury_private.role_check();
 if p_id is null or p_port is null or p_port !~ '^COM[1-9][0-9]{0,2}$' or k is null or k not in ('payment','expense','refund','open','close','manual','test','manual_order','source','reverse') then raise exception 'طلب فتح غير صالح';end if;
 if k='test' then perform nexus_treasury_private.role_check(true);end if;
 select c.rules into strict rules from nexus_drawer_private.config c where id;
 if k='manual_order' then label:='payment';elsif k='source' then label:='expense';elsif k='reverse' then label:='refund';else label:=k;end if;
 if k<>'test' and (not (rules->>'enabled')::boolean or not coalesce((rules->>label)::boolean,false)) then return jsonb_build_object('allowed',false,'reason','disabled');end if;
 if k in ('manual','test','refund') then
  if k='refund' then perform nexus_treasury_private.role_check(true);end if;
  if p_ref is not null or length(why) not between 1 and 500 then raise exception 'سبب فتح الدرج إجباري';end if;ref:=k||':'||p_id;
 elsif p_ref is null then raise exception 'مرجع العملية إجباري';
 elsif k='payment' then
  select * into q from nexus_treasury_private.requests where id=p_ref and actor=auth.uid() and at>now()-interval '5 minutes';
  if not found or q.payload->>'kind' not in ('counter','debt') or q.payload->>'method' is distinct from 'cash' then raise exception 'لا توجد دفعة نقدية مؤكدة';end if;
  a:=round((q.payload->>'amount')::numeric*100)::bigint;ref:='payment:'||p_ref;why:='دفعة زبون نقدية';
 elsif k='manual_order' then
  select p.id,round(p.amount*100)::bigint into pay_id,a from public.dtf_payments p join public.dtf_orders o on o.id=p.order_id where o.id=p_ref and o.order_source='counter' and p.received_by=auth.uid() and p.method='cash' and p.amount>0 and p.created_at>now()-interval '5 minutes' and abs(extract(epoch from (p.created_at-o.created_at)))<60 and exists(select 1 from nexus_treasury_private.journal z where z.source_ref='customer:'||p.id and z.actor=auth.uid()) order by p.id limit 1;
  if not found then raise exception 'لا يوجد تسبيق نقدي مؤكد';end if;ref:='manual-order:'||p_ref;why:='تسبيق طلبية يدوية';
 elsif k in ('expense','source','reverse') then
  select * into j from nexus_treasury_private.journal where id=p_ref and actor=auth.uid() and at>now()-interval '5 minutes' and 'reception' in (source,destination);
  if not found then raise exception 'لا توجد حركة نقدية مؤكدة';end if;
  if k='expense' and j.kind not in ('expense','withdrawal','deposit','transfer') then raise exception 'نوع الحركة غير صالح';end if;
  if k='source' and j.kind not in ('supplier','courier') then raise exception 'نوع الحركة غير صالح';end if;
  if k='reverse' and coalesce(j.source_ref,'') not like 'reverse:%' then raise exception 'لا توجد حركة تصحيح';end if;
  a:=j.amount;ref:='journal:'||j.id;why:=j.reason;
 elsif k='open' then
  select * into s from nexus_treasury_private.sessions where id=p_ref and opened_by=auth.uid() and opened_at>now()-interval '5 minutes';
  if not found then raise exception 'جلسة غير موجودة';end if;a:=s.opening_actual;ref:='open:'||p_ref;why:='فتح الكونتوار';
 elsif k='close' then
  select * into s from nexus_treasury_private.sessions where close_request=p_ref and closed_by=auth.uid() and closed_at>now()-interval '5 minutes';
  if not found then raise exception 'جلسة غير موجودة';end if;a:=s.closing_actual;ref:='close:'||p_ref;why:='إغلاق الكونتوار';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,731130));
 if exists(select 1 from nexus_drawer_private.events where actor=auth.uid() and at>clock_timestamp()-interval '1 second') then return jsonb_build_object('allowed',false,'reason','rate_limit');end if;
 insert into nexus_drawer_private.events(id,actor,actor_name,kind,ref,amount,reason,port) select p_id,auth.uid(),full_name,label,ref,a,left(why,500),p_port from public.dtf_profiles where id=auth.uid() and active on conflict do nothing;
 if not found then return jsonb_build_object('allowed',false,'reason','duplicate');end if;return jsonb_build_object('allowed',true,'id',p_id);
end$$;
create or replace function public.dtf_drawer_finish(p_id uuid,p_state text,p_detail text) returns boolean language plpgsql security definer set search_path='' as $$
begin perform nexus_treasury_private.role_check();if p_state is null or p_state not in ('sent','failed') then raise exception 'نتيجة غير صالحة';end if;
 update nexus_drawer_private.events set state=p_state,finished_at=clock_timestamp(),detail=left(coalesce(p_detail,''),300) where id=p_id and actor=auth.uid() and state='reserved';return found;end$$;
create or replace function public.dtf_drawer_history(p_limit integer default 100) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform nexus_treasury_private.role_check(true);return (select coalesce(jsonb_agg(to_jsonb(x) order by at desc),'[]'::jsonb) from (select id,actor_name,at,kind,amount,reason,port,state,finished_at,detail from nexus_drawer_private.events order by at desc limit greatest(1,least(coalesce(p_limit,100),200)))x);end$$;
revoke all on function public.dtf_drawer_settings(),public.dtf_drawer_set_rules(jsonb),public.dtf_drawer_reserve(uuid,text,uuid,text,text),public.dtf_drawer_finish(uuid,text,text),public.dtf_drawer_history(integer) from public,anon,authenticated;
grant execute on function public.dtf_drawer_settings(),public.dtf_drawer_set_rules(jsonb),public.dtf_drawer_reserve(uuid,text,uuid,text,text),public.dtf_drawer_finish(uuid,text,text),public.dtf_drawer_history(integer) to authenticated;
notify pgrst,'reload schema';
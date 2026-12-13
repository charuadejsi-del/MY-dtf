-- NEXUS Rewards: isolated validation candidate. Never execute on production until reviewed.
begin;
create schema nexus_rewards_private;
revoke all on schema nexus_rewards_private from public, anon, authenticated;
create table nexus_rewards_private.settings(
 version bigint generated always as identity primary key,
 target int not null default 30 check(target between 1 and 1000),
 discount_pct numeric(5,2) not null default 20 check(discount_pct>0 and discount_pct<=100),
 minimum_credit numeric(12,2) not null default 0 check(minimum_credit>=0),
 minimum_use numeric(12,2) not null default 0 check(minimum_use>=0),
 discount_cap numeric(12,2) check(discount_cap>0),
 valid_days int check(valid_days>0),
 services text[] not null default array['dtf','uvdtf','uvtpu'],
 created_at timestamptz not null default now()
);
insert into nexus_rewards_private.settings default values;
create table nexus_rewards_private.control(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 settings_version bigint not null references nexus_rewards_private.settings(version),
 enabled_at timestamptz,
 check(not enabled or enabled_at is not null)
);
insert into nexus_rewards_private.control(settings_version) select version from nexus_rewards_private.settings;
create table nexus_rewards_private.cycles(
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.dtf_profiles(id),
 cycle_no int not null check(cycle_no>0),
 settings_version bigint not null references nexus_rewards_private.settings(version),
 opened_at timestamptz not null default now(),
 completed_at timestamptz,
 unique(client_id,cycle_no),unique(id,client_id)
);
create unique index reward_open_cycle on nexus_rewards_private.cycles(client_id) where completed_at is null;
create table nexus_rewards_private.order_credits(
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.dtf_profiles(id),
 cycle_id uuid not null,
 order_id uuid references public.dtf_orders(id),
 group_id uuid references nexus_group_private.groups(id),
 eligible_amount numeric(12,2) not null check(eligible_amount>0),
 credited_at timestamptz not null default now(),
 reversed_at timestamptz,
 reversal_reason text,
 check(num_nonnulls(order_id,group_id)=1),
 check((reversed_at is null)=(reversal_reason is null)),
 foreign key(cycle_id,client_id) references nexus_rewards_private.cycles(id,client_id)
);
create unique index reward_credit_order on nexus_rewards_private.order_credits(order_id) where order_id is not null;
create unique index reward_credit_group on nexus_rewards_private.order_credits(group_id) where group_id is not null;
create index reward_credit_cycle on nexus_rewards_private.order_credits(cycle_id) where reversed_at is null;
create table nexus_rewards_private.coupons(
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.dtf_profiles(id),
 cycle_id uuid unique,
 settings_version bigint not null references nexus_rewards_private.settings(version),
 code text not null unique default upper(replace(gen_random_uuid()::text,'-','')),
 status text not null default 'available' check(status in ('available','reserved','used','expired','revoked')),
 issued_at timestamptz not null default now(),
 expires_at timestamptz,
 opened_at timestamptz,
 check(expires_at is null or expires_at>issued_at),
 foreign key(cycle_id,client_id) references nexus_rewards_private.cycles(id,client_id),
 unique(id,client_id)
);
create index reward_wallet on nexus_rewards_private.coupons(client_id,status,issued_at);
create table nexus_rewards_private.redemptions(
 id uuid primary key default gen_random_uuid(),
 coupon_id uuid not null, client_id uuid not null,
 order_id uuid not null references public.dtf_orders(id),
 status text not null check(status in ('reserved','used','released','revoked')),
 base_amount numeric(12,2) not null check(base_amount>=0),
 discount_amount numeric(12,2) not null check(discount_amount between 0 and base_amount),
 created_at timestamptz not null default now(),
 foreign key(coupon_id,client_id) references nexus_rewards_private.coupons(id,client_id)
);
create unique index reward_coupon_once on nexus_rewards_private.redemptions(coupon_id) where status in ('reserved','used');
create unique index reward_order_discount_once on nexus_rewards_private.redemptions(order_id) where status in ('reserved','used');
create table nexus_rewards_private.audit_log(
 id bigint generated always as identity primary key,
 client_id uuid references public.dtf_profiles(id),
 actor_id uuid references public.dtf_profiles(id),
 action text not null, reason text not null check(length(trim(reason))>0),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
do $$ declare t text; begin
 foreach t in array array['settings','control','cycles','order_credits','coupons','redemptions','audit_log'] loop
 execute format('alter table nexus_rewards_private.%I enable row level security',t);
 execute format('revoke all on table nexus_rewards_private.%I from public,anon,authenticated',t);
 end loop;
end $$;
-- Worker entry point only. No triggers, scheduling, or public endpoints in validation candidate.
-- Lock a per-client advisory key, then reread canonical order/group. Caller must be trusted.
create function nexus_rewards_private.reconcile(p_order uuid) returns text
language plpgsql security invoker set search_path='' as $$
declare
 o public.dtf_orders; g uuid; cfg nexus_rewards_private.control;
 s nexus_rewards_private.settings; c nexus_rewards_private.cycles;
 prior nexus_rewards_private.order_credits;
 amount numeric; eligible boolean; n int;
begin
 select * into o from public.dtf_orders where id=p_order;
 if not found then return 'missing'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards:'||o.client_id::text,0));
 select * into o from public.dtf_orders where id=p_order;
 if not found then return 'missing'; end if;
 select m.group_id into g from nexus_group_private.members m where m.order_id=o.id;
 select * into prior from nexus_rewards_private.order_credits r where
   (g is null and r.order_id=o.id) or (g is not null and r.group_id=g);
 select * into cfg from nexus_rewards_private.control where singleton;
 if prior.id is not null then
  select * into c from nexus_rewards_private.cycles where id=prior.cycle_id;
 else
  if not cfg.enabled then return 'disabled'; end if;
  select * into c from nexus_rewards_private.cycles where client_id=o.client_id and completed_at is null;
 end if;
 select * into s from nexus_rewards_private.settings where version=coalesce(c.settings_version,cfg.settings_version);
 if g is null then
  amount:=coalesce(o.print_amount,0);
  eligible:=coalesce(o.status::text='delivered' and o.print_amount>0
    and coalesce(o.amount_paid,0)>=coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0)
    and coalesce(o.service_id,'dtf')=any(s.services),false);
 else
  select coalesce(sum(x.print_amount),0),
    coalesce(bool_and(x.client_id=o.client_id and x.status::text='delivered' and x.print_amount>0
      and coalesce(x.amount_paid,0)>=coalesce(x.print_amount,0)+coalesce(x.delivery_fee,0)
      and coalesce(x.service_id,'dtf')=any(s.services)),false)
  into amount,eligible
  from nexus_group_private.members m join public.dtf_orders x on x.id=m.order_id where m.group_id=g;
  eligible:=eligible and exists(select 1 from nexus_group_private.groups q where q.id=g and q.client_id=o.client_id and q.state='delivered');
 end if;
 eligible:=eligible and amount>=s.minimum_credit and amount>0
   and exists(select 1 from public.dtf_profiles p where p.id=o.client_id and p.role::text='client' and p.active);
 if prior.id is not null then
  if prior.reversed_at is null and not eligible then
   update nexus_rewards_private.order_credits set reversed_at=now(),reversal_reason='order_no_longer_eligible' where id=prior.id;
   -- Do not alter a reserved/used discount or historical payment. Flag for reconciliation.
   update nexus_rewards_private.coupons set status='revoked' where cycle_id=c.id and status='available';
   insert into nexus_rewards_private.audit_log(client_id,action,reason,details)
     values(o.client_id,'credit_reversed','order_no_longer_eligible',jsonb_build_object('credit_id',prior.id,'cycle_id',c.id,'requires_review',c.completed_at is not null));
   return 'reversed';
  end if;
  -- Re-qualification after reversal requires audited staff review; never grant twice.
  return 'already_recorded';
 end if;
 if not eligible then return 'ineligible'; end if;
 -- Do not silently grant historical orders on initial activation.
 if o.created_at < cfg.enabled_at or (g is not null and exists(
   select 1 from nexus_group_private.groups q where q.id=g and q.created_at<cfg.enabled_at)) then return 'historical_review'; end if;
 if c.id is null then
  insert into nexus_rewards_private.cycles(client_id,cycle_no,settings_version)
  select o.client_id,coalesce(max(cycle_no),0)+1,s.version from nexus_rewards_private.cycles where client_id=o.client_id returning * into c;
 end if;
 insert into nexus_rewards_private.order_credits(client_id,cycle_id,order_id,group_id,eligible_amount)
 values(o.client_id,c.id,case when g is null then o.id end,g,amount);
 select count(*) into n from nexus_rewards_private.order_credits where cycle_id=c.id and reversed_at is null;
 if n>=s.target then
  update nexus_rewards_private.cycles set completed_at=now() where id=c.id;
  insert into nexus_rewards_private.coupons(client_id,cycle_id,settings_version,expires_at)
  values(o.client_id,c.id,s.version,case when s.valid_days is not null then now()+pg_catalog.make_interval(days=>s.valid_days) end);
  return 'coupon_issued';
 end if;
 return 'credited';
end $$;
revoke all on function nexus_rewards_private.reconcile(uuid) from public,anon,authenticated;
-- Pure monetary calculation only: no price or payment writes.
create function nexus_rewards_private.discount(p_base numeric,p_pct numeric,p_cap numeric) returns numeric
language sql immutable strict set search_path='' as $$
 select least(p_base,p_cap,round(p_base*p_pct/100,2))
$$;
revoke all on function nexus_rewards_private.discount(numeric,numeric,numeric) from public,anon,authenticated;
commit;

-- Campaigns and exceptional rewards. Settings stay immutable per cycle/coupon.
begin;
create table nexus_rewards_private.campaigns(
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null unique, label text not null check(length(trim(label)) between 1 and 120),
 settings_version bigint not null references nexus_rewards_private.settings(version),
 starts_at timestamptz not null,ends_at timestamptz not null check(ends_at>starts_at),
 created_by uuid not null references public.dtf_profiles(id),created_at timestamptz not null default now(),
 cancelled_at timestamptz,
 exclude using gist (tstzrange(starts_at,ends_at,'[)') with &&) where (cancelled_at is null)
);
create table nexus_rewards_private.manual_awards(
 request_id uuid primary key,coupon_id uuid not null unique references nexus_rewards_private.coupons(id),
 client_id uuid not null references public.dtf_profiles(id),
 actor_id uuid not null references public.dtf_profiles(id),reason text not null,
 created_at timestamptz not null default now()
);
alter table nexus_rewards_private.campaigns enable row level security;
alter table nexus_rewards_private.manual_awards enable row level security;
revoke all on nexus_rewards_private.campaigns,nexus_rewards_private.manual_awards from public,anon,authenticated;
create function nexus_rewards_private.effective_settings() returns bigint language sql stable security invoker set search_path='' as $$
 select coalesce((select settings_version from nexus_rewards_private.campaigns where cancelled_at is null and starts_at<=now() and ends_at>now()),(select settings_version from nexus_rewards_private.control where singleton))
$$;
revoke all on function nexus_rewards_private.effective_settings() from public,anon,authenticated;
create or replace function nexus_rewards_private.reconcile(p_order uuid) returns text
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
 select * into s from nexus_rewards_private.settings where version=coalesce(c.settings_version,nexus_rewards_private.effective_settings());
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

create or replace function public.dtf_rewards_my_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); cfg nexus_rewards_private.control; c nexus_rewards_private.cycles; s nexus_rewards_private.settings; n bigint;
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and p.role::text='client') then
  raise exception 'Forbidden' using errcode='42501';
 end if;
 select * into cfg from nexus_rewards_private.control where singleton;
 select * into c from nexus_rewards_private.cycles where client_id=u and completed_at is null;
 select * into s from nexus_rewards_private.settings where version=coalesce(c.settings_version,nexus_rewards_private.effective_settings());
 select count(*) into n from nexus_rewards_private.order_credits where cycle_id=c.id and reversed_at is null;
 return jsonb_build_object('enabled',cfg.enabled,'financial_ready',cfg.financial_ready,'target',s.target,'discount_pct',s.discount_pct,'progress',n,'remaining',greatest(s.target-n,0),
 'cycle_no',coalesce(c.cycle_no,(select coalesce(max(cycle_no),0)+1 from nexus_rewards_private.cycles where client_id=u)),
 'credits',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'order_id',r.order_id,'group_id',r.group_id,'amount',r.eligible_amount,'credited_at',r.credited_at) order by r.credited_at,r.id) from nexus_rewards_private.order_credits r where r.cycle_id=c.id and r.reversed_at is null),'[]'::jsonb),
 'coupons',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'code',case when q.opened_at is not null then q.code end,'minimum_use',v.minimum_use,'discount_cap',v.discount_cap,'services',v.services,'discount_pct',v.discount_pct,'issued_at',q.issued_at,'expires_at',q.expires_at,'opened_at',q.opened_at,'status',case when q.status='available' and q.expires_at<=now() then 'expired' else q.status end) order by q.issued_at desc,q.id) from nexus_rewards_private.coupons q join nexus_rewards_private.settings v on v.version=q.settings_version where q.client_id=u),'[]'::jsonb),
 'cycles',coalesce((select jsonb_agg(jsonb_build_object('cycle_no',z.cycle_no,'completed_at',z.completed_at,'target',v.target) order by z.cycle_no desc) from nexus_rewards_private.cycles z join nexus_rewards_private.settings v on v.version=z.settings_version where z.client_id=u and z.completed_at is not null),'[]'::jsonb));
end $$;
revoke all on function public.dtf_rewards_my_snapshot() from public,anon,authenticated;
grant execute on function public.dtf_rewards_my_snapshot() to authenticated;
create or replace function public.dtf_rewards_admin_summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and p.role::text='admin') then raise exception 'Forbidden' using errcode='42501'; end if;
 return (select jsonb_build_object('enabled',c.enabled,'financial_ready',c.financial_ready,'target',s.target,'discount_pct',s.discount_pct,
 'participants',(select count(distinct client_id) from nexus_rewards_private.cycles),
 'issued',(select count(*) from nexus_rewards_private.coupons),
 'available',(select count(*) from nexus_rewards_private.coupons where status='available' and (expires_at is null or expires_at>now())),
 'used',(select count(*) from nexus_rewards_private.coupons where status='used'),
 'discount_total',(select coalesce(sum(discount_amount),0) from nexus_rewards_private.redemptions where status='used'),
 'review_count',(select count(*) from nexus_rewards_private.audit_log where action in ('credit_reversed','redemption_review') and details->>'requires_review'='true'))
 from nexus_rewards_private.control c join nexus_rewards_private.settings s on s.version=nexus_rewards_private.effective_settings() where c.singleton);
end $$;
revoke all on function public.dtf_rewards_admin_summary() from public,anon,authenticated;
grant execute on function public.dtf_rewards_admin_summary() to authenticated;

create function nexus_rewards_private.require_admin() returns uuid language plpgsql stable security invoker set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and role::text='admin' and active) then raise exception 'Forbidden' using errcode='42501';end if;
 return u;
end $$;
revoke all on function nexus_rewards_private.require_admin() from public,anon,authenticated;
create function public.dtf_rewards_campaign_create(p_request uuid,p_label text,p_starts timestamptz,p_ends timestamptz,p_target int,p_pct numeric,p_reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=nexus_rewards_private.require_admin(); c nexus_rewards_private.campaigns; v bigint;s nexus_rewards_private.settings;
begin
 if p_request is null or length(trim(coalesce(p_label,''))) not between 1 and 120 or length(trim(coalesce(p_reason,''))) not between 1 and 500 or p_starts is null or p_ends is null or p_ends<=p_starts or p_ends<=now() or p_target is null or p_target not between 1 and 1000 or p_pct is null or p_pct::text in ('NaN','Infinity','-Infinity') or p_pct<=0 or p_pct>100 then raise exception 'Invalid campaign' using errcode='22023';end if;
 perform 1 from nexus_rewards_private.control where singleton for update;
 select * into c from nexus_rewards_private.campaigns where request_id=p_request;
 if c.id is not null then
  if c.created_by<>u or c.label<>trim(p_label) or c.starts_at<>p_starts or c.ends_at<>p_ends or not exists(select 1 from nexus_rewards_private.settings where version=c.settings_version and target=p_target and discount_pct=p_pct) then raise exception 'Request mismatch' using errcode='22023';end if;
  return c.id;
 end if;
 select x.* into s from nexus_rewards_private.settings x join nexus_rewards_private.control k on k.settings_version=x.version where k.singleton;
 insert into nexus_rewards_private.settings(target,discount_pct,minimum_credit,minimum_use,discount_cap,valid_days,services) values(p_target,p_pct,s.minimum_credit,s.minimum_use,s.discount_cap,s.valid_days,s.services) returning version into v;
 insert into nexus_rewards_private.campaigns(request_id,label,settings_version,starts_at,ends_at,created_by) values(p_request,trim(p_label),v,p_starts,p_ends,u) returning * into c;
 insert into nexus_rewards_private.audit_log(actor_id,action,reason,details) values(u,'campaign_created',trim(p_reason),jsonb_build_object('campaign_id',c.id,'version',v));
 return c.id;
end $$;
revoke all on function public.dtf_rewards_campaign_create(uuid,text,timestamptz,timestamptz,int,numeric,text) from public,anon,authenticated;
grant execute on function public.dtf_rewards_campaign_create(uuid,text,timestamptz,timestamptz,int,numeric,text) to authenticated;
create function public.dtf_rewards_campaign_cancel(p_campaign uuid,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=nexus_rewards_private.require_admin();
begin
 if length(trim(coalesce(p_reason,''))) not between 1 and 500 then raise exception 'Reason required' using errcode='22023';end if;
 perform 1 from nexus_rewards_private.control where singleton for update;
 update nexus_rewards_private.campaigns set cancelled_at=now() where id=p_campaign and cancelled_at is null and ends_at>now();
 if not found then return false;end if;
 insert into nexus_rewards_private.audit_log(actor_id,action,reason,details) values(u,'campaign_cancelled',trim(p_reason),jsonb_build_object('campaign_id',p_campaign));return true;
end $$;
revoke all on function public.dtf_rewards_campaign_cancel(uuid,text) from public,anon,authenticated;
grant execute on function public.dtf_rewards_campaign_cancel(uuid,text) to authenticated;
create function public.dtf_rewards_admin_award(p_request uuid,p_client uuid,p_reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=nexus_rewards_private.require_admin(); a nexus_rewards_private.manual_awards;s nexus_rewards_private.settings;q uuid;
begin
 if p_request is null or p_client is null or length(trim(coalesce(p_reason,''))) not between 1 and 500 then raise exception 'Reason required' using errcode='22023';end if;
 if not exists(select 1 from public.dtf_profiles where id=p_client and active and role::text='client') then raise exception 'Client unavailable' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards:'||p_client::text,0));
 select * into a from nexus_rewards_private.manual_awards where request_id=p_request;
 if a.coupon_id is not null then
  if a.client_id<>p_client or a.actor_id<>u or a.reason<>trim(p_reason) then raise exception 'Request mismatch' using errcode='22023';end if;
  return a.coupon_id;
 end if;
 if not exists(select 1 from nexus_rewards_private.control where singleton and enabled and financial_ready) then raise exception 'Rewards not activated' using errcode='55000';end if;
 select * into s from nexus_rewards_private.settings where version=nexus_rewards_private.effective_settings();
 insert into nexus_rewards_private.coupons(client_id,settings_version,expires_at) values(p_client,s.version,case when s.valid_days is not null then now()+pg_catalog.make_interval(days=>s.valid_days) end) returning id into q;
 insert into nexus_rewards_private.manual_awards(request_id,coupon_id,client_id,actor_id,reason) values(p_request,q,p_client,u,trim(p_reason));
 insert into nexus_rewards_private.audit_log(client_id,actor_id,action,reason,details) values(p_client,u,'manual_award',trim(p_reason),jsonb_build_object('coupon_id',q));
 insert into public.dtf_notifications(user_id,title,body) values(p_client,'مكافأة خاصة من الإدارة','لديك مكافأة جديدة في محفظتك.');
 return q;
end $$;
revoke all on function public.dtf_rewards_admin_award(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.dtf_rewards_admin_award(uuid,uuid,text) to authenticated;
create function public.dtf_rewards_admin_revoke(p_coupon uuid,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=nexus_rewards_private.require_admin(); who uuid;
begin
 if length(trim(coalesce(p_reason,''))) not between 1 and 500 then raise exception 'Reason required' using errcode='22023';end if;
 select client_id into who from nexus_rewards_private.coupons where id=p_coupon;
 if who is null then return false;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards:'||who::text,0));
 update nexus_rewards_private.coupons set status='revoked' where id=p_coupon and status='available';
 if not found then return false;end if;
 insert into nexus_rewards_private.audit_log(client_id,actor_id,action,reason,details) values(who,u,'coupon_revoked',trim(p_reason),jsonb_build_object('coupon_id',p_coupon));
 return true;
end $$;
revoke all on function public.dtf_rewards_admin_revoke(uuid,text) from public,anon,authenticated;
grant execute on function public.dtf_rewards_admin_revoke(uuid,text) to authenticated;
create function public.dtf_rewards_admin_catalog(p_client uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform nexus_rewards_private.require_admin();
 return jsonb_build_object(
 'campaigns',coalesce((select jsonb_agg(to_jsonb(x) order by x.starts_at desc) from (select c.id,c.label,c.starts_at,c.ends_at,c.cancelled_at,s.target,s.discount_pct,s.version,case when c.cancelled_at is not null then 'cancelled' when c.ends_at<=now() then 'ended' when c.starts_at>now() then 'scheduled' else 'active' end status from nexus_rewards_private.campaigns c join nexus_rewards_private.settings s on s.version=c.settings_version order by c.starts_at desc limit 100)x),'[]'::jsonb),
 'coupons',coalesce((select jsonb_agg(to_jsonb(x) order by x.issued_at desc) from (select q.id,q.client_id,p.full_name,q.status,q.issued_at,q.expires_at,s.discount_pct,(a.coupon_id is not null) manual from nexus_rewards_private.coupons q join public.dtf_profiles p on p.id=q.client_id join nexus_rewards_private.settings s on s.version=q.settings_version left join nexus_rewards_private.manual_awards a on a.coupon_id=q.id where p_client is null or q.client_id=p_client order by q.issued_at desc limit 100)x),'[]'::jsonb),
 'reviews',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id,client_id,action,reason,details,created_at from nexus_rewards_private.audit_log where details->>'requires_review'='true' and (p_client is null or client_id=p_client) order by created_at desc limit 100)x),'[]'::jsonb));
end $$;
revoke all on function public.dtf_rewards_admin_catalog(uuid) from public,anon,authenticated;
grant execute on function public.dtf_rewards_admin_catalog(uuid) to authenticated;
create function public.dtf_rewards_admin_clients(p_query text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform nexus_rewards_private.require_admin();
 if length(trim(coalesce(p_query,'')))<2 then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(to_jsonb(x)) from (select id,full_name,client_code from public.dtf_profiles where active and role::text='client' and (position(lower(trim(p_query)) in lower(coalesce(full_name,'')))>0 or position(trim(p_query) in coalesce(client_code::text,''))>0) order by full_name,id limit 30)x),'[]'::jsonb);
end $$;
revoke all on function public.dtf_rewards_admin_clients(text) from public,anon,authenticated;
grant execute on function public.dtf_rewards_admin_clients(text) to authenticated;
commit;

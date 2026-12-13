-- Rewards email: optional, verified-address only, no sending by default.
begin;
alter table nexus_rewards_private.control add column email_ready boolean not null default false;
create table nexus_rewards_private.email_preferences(
 client_id uuid primary key references public.dtf_profiles(id) on delete cascade,
 opted_in boolean not null default false, consent_email text, changed_at timestamptz not null default now()
);
create table nexus_rewards_private.email_outbox(
 id uuid primary key default gen_random_uuid(),coupon_id uuid not null unique references nexus_rewards_private.coupons(id),
 client_id uuid not null references public.dtf_profiles(id),recipient text not null,
 status text not null default 'pending' check(status in ('pending','claimed','accepted','skipped','dead')),
 created_at timestamptz not null default now(),next_attempt_at timestamptz not null default now(),attempts int not null default 0,
 lease_until timestamptz,claim_token uuid,provider_id text,finished_at timestamptz,last_error text
);
create index reward_email_due on nexus_rewards_private.email_outbox(next_attempt_at,created_at) where status in ('pending','claimed');
alter table nexus_rewards_private.email_preferences enable row level security;
alter table nexus_rewards_private.email_outbox enable row level security;
revoke all on nexus_rewards_private.email_preferences,nexus_rewards_private.email_outbox from public,anon,authenticated;
create function nexus_rewards_private.confirmed_email(p_client uuid) returns text
language sql stable set search_path='' as $$
 select lower(trim(u.email)) from public.dtf_profiles p join auth.users u on u.id=p.auth_user_id
 where p.id=p_client and p.active and p.role::text='client' and u.email_confirmed_at is not null and u.email is not null
 and trim(u.email)~'^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
$$;
revoke all on function nexus_rewards_private.confirmed_email(uuid) from public,anon,authenticated;
create function public.dtf_rewards_email_preference() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();e text;
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and role::text='client' and active) then raise exception 'Forbidden' using errcode='42501';end if;
 e:=nexus_rewards_private.confirmed_email(u);
 return jsonb_build_object('available',e is not null,'opted_in',exists(select 1 from nexus_rewards_private.email_preferences where client_id=u and opted_in and consent_email=e),'ready',(select email_ready from nexus_rewards_private.control where singleton));
end $$;
revoke all on function public.dtf_rewards_email_preference() from public,anon,authenticated;
grant execute on function public.dtf_rewards_email_preference() to authenticated;
create function public.dtf_rewards_email_set(p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();e text;
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and role::text='client' and active) then raise exception 'Forbidden' using errcode='42501';end if;
 if p_enabled is null then raise exception 'Preference required' using errcode='22023';end if;
 e:=nexus_rewards_private.confirmed_email(u);
 if p_enabled and e is null then raise exception 'Verified email required' using errcode='22023';end if;
 insert into nexus_rewards_private.email_preferences(client_id,opted_in,consent_email) values(u,p_enabled,case when p_enabled then e end)
 on conflict(client_id) do update set opted_in=excluded.opted_in,consent_email=excluded.consent_email,changed_at=now();
 if not p_enabled then update nexus_rewards_private.email_outbox set status='skipped',finished_at=now(),last_error='opt_out' where client_id=u and status='pending';end if;
 return public.dtf_rewards_email_preference();
end $$;
revoke all on function public.dtf_rewards_email_set(boolean) from public,anon,authenticated;
grant execute on function public.dtf_rewards_email_set(boolean) to authenticated;
create function nexus_rewards_private.queue_reward_email() returns trigger
language plpgsql security definer set search_path='' as $$
declare e text;
begin
 if not exists(select 1 from nexus_rewards_private.control where singleton and enabled and email_ready) then return null;end if;
 e:=nexus_rewards_private.confirmed_email(new.client_id);
 if e is not null and exists(select 1 from nexus_rewards_private.email_preferences where client_id=new.client_id and opted_in and consent_email=e) then
  insert into nexus_rewards_private.email_outbox(coupon_id,client_id,recipient) values(new.id,new.client_id,e) on conflict(coupon_id) do nothing;
 end if;
 return null;
exception when others then
 raise warning 'Reward email queue failed (SQLSTATE %)',sqlstate;
 return null;
end $$;
revoke all on function nexus_rewards_private.queue_reward_email() from public,anon,authenticated;
create trigger nexus_reward_email_queue after insert on nexus_rewards_private.coupons for each row execute function nexus_rewards_private.queue_reward_email();
-- Server-only claim; no customer-facing endpoint can read email addresses or queue contents.
create function public.dtf_rewards_email_claim(p_limit int default 5)
returns table(id uuid,claim_token uuid,recipient text)
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from nexus_rewards_private.control where singleton and enabled and email_ready) then return;end if;
 update nexus_rewards_private.email_outbox o set status='dead',finished_at=now(),last_error='retry_window_closed'
 where o.status in ('pending','claimed') and (o.status='pending' or o.lease_until<=now()) and (o.created_at<now()-interval '20 hours' or o.attempts>=6);
 update nexus_rewards_private.email_outbox o set status='skipped',finished_at=now(),last_error='consent_or_coupon_changed'
 where o.status in ('pending','claimed') and (o.status='pending' or o.lease_until<=now()) and
 (not exists(select 1 from nexus_rewards_private.email_preferences p where p.client_id=o.client_id and p.opted_in and p.consent_email=o.recipient)
 or nexus_rewards_private.confirmed_email(o.client_id) is distinct from o.recipient
 or not exists(select 1 from nexus_rewards_private.coupons q where q.id=o.coupon_id and q.status='available' and (q.expires_at is null or q.expires_at>now())));
 return query
 with due as (
  select o.id from nexus_rewards_private.email_outbox o
  where (o.status='pending' or (o.status='claimed' and o.lease_until<=now())) and o.next_attempt_at<=now()
  order by o.created_at,o.id limit greatest(1,least(coalesce(p_limit,5),5)) for update skip locked
 ), claimed as (
  update nexus_rewards_private.email_outbox o set status='claimed',claim_token=gen_random_uuid(),lease_until=now()+interval '5 minutes',attempts=o.attempts+1
  from due where o.id=due.id returning o.id,o.claim_token,o.recipient
 ) select c.id,c.claim_token,c.recipient from claimed c;
end $$;
revoke all on function public.dtf_rewards_email_claim(int) from public,anon,authenticated;
grant execute on function public.dtf_rewards_email_claim(int) to service_role;
create function public.dtf_rewards_email_finish(p_id uuid,p_claim uuid,p_result text,p_provider text default null) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_result not in ('accepted','retry','dead') or p_result is null then raise exception 'Invalid email result' using errcode='22023';end if;
 update nexus_rewards_private.email_outbox o set
 status=case when p_result='accepted' then 'accepted' when p_result='dead' or attempts>=6 or created_at<now()-interval '20 hours' then 'dead' else 'pending' end,
 next_attempt_at=now()+pg_catalog.make_interval(mins=>least(60,attempts*5)),
 provider_id=case when p_result='accepted' then left(p_provider,100) else null end,
 finished_at=case when p_result='accepted' or p_result='dead' or attempts>=6 or created_at<now()-interval '20 hours' then now() end,
 last_error=case when p_result<>'accepted' then p_result end,claim_token=null,lease_until=null
 where o.id=p_id and o.claim_token=p_claim and o.status='claimed';
 return found;
end $$;
revoke all on function public.dtf_rewards_email_finish(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.dtf_rewards_email_finish(uuid,uuid,text,text) to service_role;
commit;

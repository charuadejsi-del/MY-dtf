-- Queue and settings API. No financial changes and no automatic activation.
begin;
create table nexus_rewards_private.event_queue(
 order_id uuid primary key references public.dtf_orders(id) on delete cascade,
 queued_at timestamptz not null default now(),
 attempts int not null default 0,
 next_attempt_at timestamptz not null default now(),
 last_error text
);
alter table nexus_rewards_private.event_queue enable row level security;
revoke all on nexus_rewards_private.event_queue from public,anon,authenticated;
create index reward_queue_due on nexus_rewards_private.event_queue(next_attempt_at,queued_at);
create function nexus_rewards_private.enqueue() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from nexus_rewards_private.control where singleton and enabled) then return null;end if;
 if tg_op='UPDATE' then
   if old.status::text<>'delivered' and new.status::text<>'delivered' then return null;end if;
   if (old.status,old.amount_paid,old.print_amount,old.delivery_fee,old.service_id) is not distinct from
      (new.status,new.amount_paid,new.print_amount,new.delivery_fee,new.service_id) then return null;end if;
 elsif new.status::text<>'delivered' then return null;
 end if;
 insert into nexus_rewards_private.event_queue(order_id) values(new.id)
 on conflict(order_id) do update set queued_at=now(),next_attempt_at=now(),attempts=0,last_error=null;
 return null;
end $$;
revoke all on function nexus_rewards_private.enqueue() from public,anon,authenticated;
create trigger nexus_rewards_enqueue after insert or update of status,amount_paid,print_amount,delivery_fee,service_id
 on public.dtf_orders for each row execute function nexus_rewards_private.enqueue();
create function nexus_rewards_private.process_events(p_limit int default 50) returns int
language plpgsql security invoker set search_path='' as $$
declare e nexus_rewards_private.event_queue; done int:=0; outcome text; who uuid;
begin
 if not exists(select 1 from nexus_rewards_private.control where singleton and enabled) then return 0;end if;
 -- Serialize workers; per-client advisory locks remain in reconcile.
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards-worker',0)) then return 0;end if;
 for e in select * from nexus_rewards_private.event_queue where next_attempt_at<=now()
   order by queued_at,order_id limit greatest(1,least(coalesce(p_limit,50),200)) for update skip locked
 loop
  begin
   outcome:=nexus_rewards_private.reconcile(e.order_id);
   if outcome in ('credited','coupon_issued') then
    select client_id into who from public.dtf_orders where id=e.order_id;
    insert into public.dtf_notifications(user_id,order_id,title,body)
     values(who,e.order_id,case when outcome='coupon_issued' then 'تم فتح صندوق المكافآت!' else 'تم تسجيل طلبية جديدة في مسار مكافآتك!' end,
       case when outcome='coupon_issued' then 'لديك مكافأة جديدة في محفظتك.' else 'أنت الآن أقرب إلى جائزتك القادمة.' end);
   end if;
   delete from nexus_rewards_private.event_queue where order_id=e.order_id;
   done:=done+1;
  exception when others then
   update nexus_rewards_private.event_queue set attempts=attempts+1,last_error=sqlstate,
     next_attempt_at=now()+pg_catalog.make_interval(mins=>least(60,attempts+1)) where order_id=e.order_id;
  end;
 end loop;
 return done;
end $$;
revoke all on function nexus_rewards_private.process_events(int) from public,anon,authenticated;
create function public.dtf_rewards_open_coupon(p_coupon uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); q nexus_rewards_private.coupons;
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and active and role::text='client') then raise exception 'Forbidden' using errcode='42501';end if;
 update nexus_rewards_private.coupons set opened_at=coalesce(opened_at,now()) where id=p_coupon and client_id=u and status='available' and (expires_at is null or expires_at>now()) returning * into q;
 if not found then raise exception 'Coupon unavailable' using errcode='42501';end if;
 return jsonb_build_object('id',q.id,'opened_at',q.opened_at,'code',q.code);
end $$;
revoke all on function public.dtf_rewards_open_coupon(uuid) from public,anon,authenticated;
grant execute on function public.dtf_rewards_open_coupon(uuid) to authenticated;
create function public.dtf_rewards_admin_settings(p_target int,p_pct numeric,p_min_credit numeric,p_min_use numeric,p_cap numeric,p_days int,p_services text[],p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v bigint; old_v bigint;
begin
 if u is null or not exists(select 1 from public.dtf_profiles where id=u and active and role::text='admin') then raise exception 'Forbidden' using errcode='42501';end if;
 if length(trim(coalesce(p_reason,'')))=0 or p_target is null or p_pct is null or p_min_credit is null or p_min_use is null or coalesce(cardinality(p_services),0)=0 or array_position(p_services,null) is not null or not p_services <@ array['dtf','uvdtf','uvtpu'] then raise exception 'Invalid settings' using errcode='22023';end if;
 select settings_version into old_v from nexus_rewards_private.control where singleton for update;
 insert into nexus_rewards_private.settings(target,discount_pct,minimum_credit,minimum_use,discount_cap,valid_days,services)
 values(p_target,p_pct,p_min_credit,p_min_use,p_cap,p_days,p_services) returning version into v;
 update nexus_rewards_private.control set settings_version=v where singleton;
 insert into nexus_rewards_private.audit_log(actor_id,action,reason,details) values(u,'settings_changed',p_reason,jsonb_build_object('previous_version',old_v,'version',v));
 return v;
end $$;
revoke all on function public.dtf_rewards_admin_settings(int,numeric,numeric,numeric,numeric,int,text[],text) from public,anon,authenticated;
grant execute on function public.dtf_rewards_admin_settings(int,numeric,numeric,numeric,numeric,int,text[],text) to authenticated;
commit;

begin;
create table public.dtf_workforce_messages (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null default auth.uid() references public.dtf_profiles(id) on delete cascade,
 recipient_id uuid not null references public.dtf_profiles(id) on delete cascade,
 kind text not null default 'chat' check(kind in ('chat','help')),
 body text not null check(char_length(trim(body)) between 1 and 2000),
 created_at timestamptz not null default now(),
 check(sender_id<>recipient_id)
);
create index dtf_workforce_messages_sender on public.dtf_workforce_messages(sender_id,created_at desc);
create index dtf_workforce_messages_recipient on public.dtf_workforce_messages(recipient_id,created_at desc);
alter table public.dtf_workforce_messages enable row level security;
revoke all on public.dtf_workforce_messages from public,anon,authenticated;
grant select on public.dtf_workforce_messages to authenticated;
grant insert(recipient_id,kind,body) on public.dtf_workforce_messages to authenticated;
create policy workforce_messages_read on public.dtf_workforce_messages for select to authenticated using ((select public.dtf_my_role()) in ('admin','manager','designer','printer') and ((select auth.uid())=sender_id or (select auth.uid())=recipient_id));
create policy workforce_messages_send on public.dtf_workforce_messages for insert to authenticated with check (
 sender_id=(select auth.uid()) and (select public.dtf_my_role()) in ('admin','manager','designer','printer')
 and exists(select 1 from public.dtf_profiles p where p.id=recipient_id and p.active and p.role in ('admin','manager','designer','printer'))
 and (kind='chat' or exists(select 1 from public.dtf_profiles p where p.id=recipient_id and p.role in ('admin','manager')))
);
create or replace function nexus_push_private.workforce_message_push() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.dtf_profiles p where p.id=new.recipient_id and p.active and p.role='admin') then
 perform nexus_push_private.enqueue_wake();
 else
 perform nexus_push_private.personal_event(new.recipient_id,'pro','team_chat');
 end if;
 return new;
exception when others then raise warning 'Workforce message push failed'; return new;
end $$;
revoke all on function nexus_push_private.workforce_message_push() from public,anon,authenticated;
create trigger dtf_workforce_message_push after insert on public.dtf_workforce_messages for each row execute function nexus_push_private.workforce_message_push();

create table public.dtf_workforce_sessions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.dtf_profiles(id) on delete cascade,
 order_id uuid not null references public.dtf_orders(id) on delete cascade,
 started_at timestamptz not null default clock_timestamp(),
 ended_at timestamptz,
 check(ended_at is null or ended_at>=started_at)
);
create unique index dtf_workforce_single_timer on public.dtf_workforce_sessions(user_id) where ended_at is null;
create index dtf_workforce_sessions_history on public.dtf_workforce_sessions(user_id,started_at desc);
alter table public.dtf_workforce_sessions enable row level security;
revoke all on public.dtf_workforce_sessions from public,anon,authenticated;
grant select on public.dtf_workforce_sessions to authenticated;
create policy workforce_session_read on public.dtf_workforce_sessions for select to authenticated using ((select auth.uid())=user_id and (select public.dtf_my_role()) in ('designer','printer','manager'));
create or replace function public.dtf_workforce_timer(p_order uuid,p_start boolean) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.dtf_role:=public.dtf_my_role();
begin
 if u is null or r is null or r not in ('designer','printer','manager') then raise exception 'غير مصرح'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,0));
 if p_start then
  perform public.dtf_require_shift();
  if not exists(select 1 from public.dtf_orders o where o.id=p_order and ((r='designer' and o.designer_id=u and o.status='in_design') or (r='printer' and o.printer_id=u and o.status='printing') or (r='manager' and o.manager_id=u and o.status in ('in_design','ready_to_print','printing'))) for update) then raise exception 'المهمة ليست في عهدتك الآن'; end if;
  if exists(select 1 from public.dtf_workforce_sessions where user_id=u and order_id=p_order and ended_at is null) then return; end if;
  update public.dtf_workforce_sessions set ended_at=clock_timestamp() where user_id=u and ended_at is null;
  insert into public.dtf_workforce_sessions(user_id,order_id) values(u,p_order);
 else
  update public.dtf_workforce_sessions set ended_at=clock_timestamp() where user_id=u and order_id=p_order and ended_at is null;
 end if;
end $$;
revoke all on function public.dtf_workforce_timer(uuid,boolean) from public,anon;
grant execute on function public.dtf_workforce_timer(uuid,boolean) to authenticated;
create or replace function nexus_push_private.workforce_close_task() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.dtf_workforce_sessions s set ended_at=clock_timestamp()
 where s.order_id=new.id and s.ended_at is null and not exists (
 select 1 from public.dtf_profiles p where p.id=s.user_id and p.active and (
 (p.role='designer' and new.designer_id=p.id and new.status='in_design') or
 (p.role='printer' and new.printer_id=p.id and new.status='printing') or
 (p.role='manager' and new.manager_id=p.id and new.status in ('in_design','ready_to_print','printing'))));
 return new;
exception when others then raise warning 'Workforce timer close failed'; return new;
end $$;
revoke all on function nexus_push_private.workforce_close_task() from public,anon,authenticated;
create trigger dtf_workforce_close_task after update of status,designer_id,printer_id,manager_id on public.dtf_orders for each row execute function nexus_push_private.workforce_close_task();
create or replace function nexus_push_private.workforce_close_shift() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.clock_out is not null and old.clock_out is null then
 update public.dtf_workforce_sessions set ended_at=greatest(started_at,new.clock_out) where user_id=new.user_id and ended_at is null;
 end if; return new;
exception when others then raise warning 'Workforce shift timer close failed'; return new;
end $$;
revoke all on function nexus_push_private.workforce_close_shift() from public,anon,authenticated;
create trigger dtf_workforce_close_shift after update of clock_out on public.dtf_attendance for each row execute function nexus_push_private.workforce_close_shift();

create or replace function public.dtf_workforce_history() returns table(event_id bigint,order_id uuid,code bigint,kind text,at timestamptz,length_cm numeric)
language sql stable security definer set search_path='' as $$
 select e.id,e.order_id,o.code,e.to_status::text,e.created_at,o.final_length_cm
 from public.dtf_order_events e join public.dtf_orders o on o.id=e.order_id
 where auth.uid() is not null and e.actor_id=auth.uid()
 and e.created_at>=now()-interval '30 days'
 and ((public.dtf_my_role()='designer' and e.from_status='in_design' and e.to_status='ready_to_print')
 or (public.dtf_my_role()='printer' and e.from_status='printing' and e.to_status in ('printed','ready_pickup'))
 or (public.dtf_my_role()='manager' and e.from_status is distinct from e.to_status))
 order by e.created_at desc limit 2000
$$;
revoke all on function public.dtf_workforce_history() from public,anon;
grant execute on function public.dtf_workforce_history() to authenticated;
commit;
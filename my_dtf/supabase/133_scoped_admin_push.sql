-- Unscoped wakes stay available for forced scans and compatibility.
create function nexus_push_private.enqueue_wake(p_scope text)
returns bigint language plpgsql set search_path = '' as $$
declare wake_ticket text; request_id bigint;
begin
  wake_ticket := gen_random_uuid()::text || gen_random_uuid()::text;
  insert into nexus_push_private.wake_tickets(ticket,expires_at)
    values(wake_ticket,clock_timestamp()+interval '90 seconds');
  select net.http_post(
    url := 'https://rgvstogngayhbyvijrbd.supabase.co/functions/v1/dtf-nexus-push',
    headers := jsonb_build_object('Content-Type','application/json','x-nexus-dispatch',wake_ticket),
    body := jsonb_build_object('scope',p_scope),
    timeout_milliseconds := 10000
  ) into request_id;
  return request_id;
end $$;
revoke all on function nexus_push_private.enqueue_wake(text) from public,anon,authenticated;

alter table nexus_push_private.dispatch_state add column scope_fingerprints jsonb;

create or replace function nexus_push_private.dispatch(p_force boolean default false)
returns bigint language plpgsql set search_path = '' as $$
declare previous jsonb; current_scopes jsonb; wake_scope text; request_id bigint;
begin
  delete from nexus_push_private.wake_tickets where expires_at<=clock_timestamp();
  select scope_fingerprints into previous from nexus_push_private.dispatch_state where id for update;
  select jsonb_build_object(
    'orders',(select max(created_at) from public.dtf_orders),
    'chat',(select max(created_at) from public.dtf_messages where not from_staff),
    'production',md5(jsonb_build_object(
      'runs',(select max(created_at) from public.dtf_print_runs),
      'machines',(select coalesce(jsonb_agg(jsonb_build_array(m.id,m.status,
        case when l.read_at is null then 'unknown'
          when not public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until) then 'stale'
          else l.connection end,
        case when public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until)
          then (l.activity='error') else false end,
        r.id,coalesce(r.remaining_m<=s.roll_alert_m,false)) order by m.id),'[]'::jsonb)
        from public.dtf_machines m
        left join public.dtf_machine_live l on l.machine_id=m.id and l.printer_key=m.printexp_id
        left join public.dtf_rolls r on r.machine_id=m.id and r.status='active'
        left join public.dtf_settings s on s.id=1 where m.active)
    )::text)
  ) into current_scopes;
  update nexus_push_private.dispatch_state
    set scope_fingerprints=current_scopes,fingerprint=md5(current_scopes::text) where id;
  if not p_force and (previous is null or previous=current_scopes) then return null; end if;
  if p_force then
    request_id := nexus_push_private.enqueue_wake();
  else
    for wake_scope in select key from jsonb_each(current_scopes)
      where value is distinct from previous->key order by key
    loop
      request_id := nexus_push_private.enqueue_wake(wake_scope);
    end loop;
  end if;
  update nexus_push_private.dispatch_state set last_sent=now() where id;
  return request_id;
end $$;

create or replace function nexus_push_private.instant_wake_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
declare wake_scope text;
begin
  if TG_TABLE_SCHEMA <> 'public' then return null; end if;
  case TG_TABLE_NAME
    when 'dtf_messages' then
      if not exists(select 1 from nexus_new_rows where not from_staff) then return null; end if;
      wake_scope := 'chat';
    when 'dtf_orders' then
      if not exists(select 1 from nexus_new_rows) then return null; end if;
      wake_scope := 'orders';
    when 'dtf_print_runs' then
      if not exists(select 1 from nexus_new_rows where outcome in ('completed','failed')) then return null; end if;
      wake_scope := 'production';
    else return null;
  end case;
  begin
    perform nexus_push_private.enqueue_wake(wake_scope);
  exception when others then
    raise warning 'Nexus push enqueue failed; periodic fallback remains active';
  end;
  return null;
end $$;

create or replace function nexus_push_private.workforce_message_push()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.dtf_profiles p where p.id=new.recipient_id and p.active and p.role='admin') then
    perform nexus_push_private.enqueue_wake('chat');
  else
    perform nexus_push_private.personal_event(new.recipient_id,'pro','team_chat');
  end if;
  return new;
exception when others then
  raise warning 'Workforce message push failed';
  return new;
end $$;

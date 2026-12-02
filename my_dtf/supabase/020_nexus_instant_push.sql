-- Requires the existing Nexus dispatch_state, pg_net and pg_cron installation.
begin;
create table if not exists nexus_push_private.wake_tickets (ticket text primary key, expires_at timestamptz not null);
revoke all on nexus_push_private.wake_tickets from public,anon,authenticated;
grant select,delete on nexus_push_private.wake_tickets to service_role;
CREATE OR REPLACE FUNCTION public.dtf_push_authorized(p_secret text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare consumed text;
begin
 delete from nexus_push_private.wake_tickets where ticket=p_secret and expires_at>clock_timestamp() returning ticket into consumed;
 return consumed is not null;
end $function$;

CREATE OR REPLACE FUNCTION nexus_push_private.enqueue_wake()
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare k text; rid bigint;
begin
 k:=gen_random_uuid()::text||gen_random_uuid()::text;
 insert into nexus_push_private.wake_tickets(ticket,expires_at) values(k,clock_timestamp()+interval '90 seconds');
 select net.http_post(url:='https://pxifieuohgthtqkwasug.supabase.co/functions/v1/dtf-nexus-push',
 headers:=jsonb_build_object('Content-Type','application/json','x-nexus-dispatch',k),
 body:='{}'::jsonb,timeout_milliseconds:=10000) into rid;
 return rid;
end $function$;

CREATE OR REPLACE FUNCTION nexus_push_private.dispatch(p_force boolean DEFAULT false)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare f text; prior text; rid bigint;
begin
 delete from nexus_push_private.wake_tickets where expires_at<=clock_timestamp();
 select fingerprint into prior from nexus_push_private.dispatch_state where id for update;
 select md5(jsonb_build_object(
 'orders',(select max(created_at) from public.dtf_orders),
 'messages',(select max(created_at) from public.dtf_messages where not from_staff),
 'runs',(select max(created_at) from public.dtf_print_runs),
 'machines',(select coalesce(jsonb_agg(jsonb_build_array(m.id,m.status,
 case when l.read_at is null then 'unknown'
 when l.read_at<now()-interval '45 seconds' or l.updated_at<now()-interval '45 seconds' then 'stale'
 else l.connection end,
 case when l.read_at>=now()-interval '45 seconds' and l.updated_at>=now()-interval '45 seconds' then (l.activity='error') else false end,
 r.id,coalesce(r.remaining_m<=s.roll_alert_m,false)) order by m.id),'[]'::jsonb)
 from public.dtf_machines m left join public.dtf_machine_live l on l.machine_id=m.id and l.printer_key=m.printexp_id
 left join public.dtf_rolls r on r.machine_id=m.id and r.status='active'
 left join public.dtf_settings s on s.id=1 where m.active)
 )::text) into f;
 if not p_force and (prior is null or f=prior) then
 update nexus_push_private.dispatch_state set fingerprint=f where id; return null;
 end if;
 rid:=nexus_push_private.enqueue_wake();
 update nexus_push_private.dispatch_state set fingerprint=f,last_sent=now() where id;
 return rid;
end $function$;

CREATE OR REPLACE FUNCTION nexus_push_private.instant_wake_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if TG_TABLE_SCHEMA<>'public' then return null; end if;
 if TG_TABLE_NAME='dtf_messages' then
   if not exists(select 1 from nexus_new_rows where from_staff=false) then return null; end if;
 elsif TG_TABLE_NAME='dtf_orders' then
   if not exists(select 1 from nexus_new_rows) then return null; end if;
 elsif TG_TABLE_NAME='dtf_print_runs' then
   if not exists(select 1 from nexus_new_rows where outcome in ('completed','failed')) then return null; end if;
 else return null;
 end if;
 begin
   perform nexus_push_private.enqueue_wake();
 exception when others then
   raise warning 'Nexus push enqueue failed; periodic fallback remains active';
 end;
 return null;
end $function$;
revoke all on function public.dtf_push_authorized(text) from public,anon,authenticated;
grant execute on function public.dtf_push_authorized(text) to service_role;
revoke all on function nexus_push_private.enqueue_wake() from public,anon,authenticated;
revoke all on function nexus_push_private.dispatch(boolean) from public,anon,authenticated;
revoke all on function nexus_push_private.instant_wake_trigger() from public,anon,authenticated;
drop trigger if exists nexus_instant_order on public.dtf_orders;
create trigger nexus_instant_order after insert on public.dtf_orders referencing new table as nexus_new_rows for each statement execute function nexus_push_private.instant_wake_trigger();
drop trigger if exists nexus_instant_message on public.dtf_messages;
create trigger nexus_instant_message after insert on public.dtf_messages referencing new table as nexus_new_rows for each statement execute function nexus_push_private.instant_wake_trigger();
drop trigger if exists nexus_instant_print on public.dtf_print_runs;
create trigger nexus_instant_print after insert on public.dtf_print_runs referencing new table as nexus_new_rows for each statement execute function nexus_push_private.instant_wake_trigger();
update nexus_push_private.dispatch_state set secret=gen_random_uuid()::text||gen_random_uuid()::text where id;
commit;

-- Nexus Smart Connect 360. Requires 020_nexus_instant_push.sql and the existing private schema.
begin;
create table if not exists public.dtf_personal_push_devices (user_id uuid not null references public.dtf_profiles(id) on delete cascade,token text not null check(char_length(token) between 20 and 4096),app text not null check(app in ('client','pro')),updated_at timestamptz not null default now(),primary key(user_id,token,app));
alter table public.dtf_personal_push_devices enable row level security;
revoke all on public.dtf_personal_push_devices from public,anon,authenticated;
grant select,insert,update,delete on public.dtf_personal_push_devices to authenticated;
grant select,delete on public.dtf_personal_push_devices to service_role;
drop policy if exists own_personal_device on public.dtf_personal_push_devices;
create policy own_personal_device on public.dtf_personal_push_devices for all to authenticated using (user_id=(select auth.uid()) and ((app='client' and (select public.dtf_my_role())='client') or (app='pro' and (select public.dtf_my_role()) in ('manager','designer','printer')))) with check (user_id=(select auth.uid()) and ((app='client' and (select public.dtf_my_role())='client') or (app='pro' and (select public.dtf_my_role()) in ('manager','designer','printer'))));
create table if not exists public.dtf_personal_push_events (id uuid primary key default gen_random_uuid(),user_id uuid not null references public.dtf_profiles(id) on delete cascade,app text not null check(app in ('client','pro')),kind text not null,created_at timestamptz not null default clock_timestamp());
create index if not exists dtf_personal_push_events_user_time on public.dtf_personal_push_events(user_id,app,created_at desc);
alter table public.dtf_personal_push_events enable row level security;
revoke all on public.dtf_personal_push_events from public,anon,authenticated;
grant select on public.dtf_personal_push_events to authenticated;
drop policy if exists own_personal_events on public.dtf_personal_push_events;
create policy own_personal_events on public.dtf_personal_push_events for select to authenticated using (user_id=(select auth.uid()) and ((app='client' and (select public.dtf_my_role())='client') or (app='pro' and (select public.dtf_my_role()) in ('manager','designer','printer'))));
create table if not exists nexus_push_private.personal_tickets(ticket text primary key,user_id uuid not null,app text not null,expires_at timestamptz not null);
revoke all on nexus_push_private.personal_tickets from public,anon,authenticated;
grant select,delete on nexus_push_private.personal_tickets to service_role;
CREATE OR REPLACE FUNCTION public.dtf_personal_push_claim(p_secret text)
 RETURNS TABLE(user_id uuid, app text)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 delete from nexus_push_private.personal_tickets t where t.ticket=p_secret and t.expires_at>clock_timestamp() returning t.user_id,t.app;
 $function$;

CREATE OR REPLACE FUNCTION nexus_push_private.personal_event(u uuid, a text, k text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare t text;
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and ((a='client' and p.role='client') or (a='pro' and p.role in ('manager','designer','printer')))) then return; end if;
 insert into public.dtf_personal_push_events(user_id,app,kind) values(u,a,k);
 if not exists(select 1 from public.dtf_personal_push_devices d where d.user_id=u and d.app=a and d.updated_at>now()-interval '30 days') then return; end if;
 t:=gen_random_uuid()::text||gen_random_uuid()::text;
 insert into nexus_push_private.personal_tickets values(t,u,a,clock_timestamp()+interval '90 seconds');
 perform net.http_post(url:='https://rgvstogngayhbyvijrbd.supabase.co/functions/v1/dtf-personal-push',
 headers:=jsonb_build_object('Content-Type','application/json','x-nexus-dispatch',t),body:='{}'::jsonb,timeout_milliseconds:=10000);
end $function$;

CREATE OR REPLACE FUNCTION nexus_push_private.personal_roll()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare lim numeric; u uuid;
begin
 select roll_alert_m into lim from public.dtf_settings where id=1;
 if NEW.status='active' and NEW.remaining_m<=lim and (OLD.status is distinct from NEW.status or OLD.remaining_m>lim) then
 select operator_id into u from public.dtf_machines where id=NEW.machine_id and active;
 perform nexus_push_private.personal_event(u,'pro','roll');
 end if;
 return NEW;
exception when others then raise warning 'Nexus personal roll alert failed'; return NEW;
end $function$;

CREATE OR REPLACE FUNCTION nexus_push_private.personal_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid; k text;
begin
 if TG_OP='INSERT' then return NEW; end if;
 if NEW.status is distinct from OLD.status then
   k:=case NEW.status::text when 'in_design' then 'design' when 'ready_to_print' then 'ready_print' when 'printing' then 'printing' when 'printed' then 'printed' when 'ready_pickup' then 'pickup' when 'shipped' then 'shipped' when 'delivered' then 'delivered' when 'rejected' then 'rejected' when 'cancelled' then 'cancelled' else null end;
   if k is not null then perform nexus_push_private.personal_event(NEW.client_id,'client',k); end if;
 end if;
 if NEW.designer_id is not null and NEW.status='in_design' and (NEW.designer_id is distinct from OLD.designer_id or NEW.status is distinct from OLD.status) then
   perform nexus_push_private.personal_event(NEW.designer_id,'pro','design_task');
 end if;
 if NEW.status='ready_to_print' and (NEW.status is distinct from OLD.status or NEW.printer_id is distinct from OLD.printer_id) then
   for u in select id from public.dtf_profiles where active and role='printer' and (NEW.printer_id is null or id=NEW.printer_id) loop
     perform nexus_push_private.personal_event(u,'pro','print_task');
   end loop;
 end if;
 if NEW.status='printed' and OLD.status is distinct from NEW.status then perform nexus_push_private.personal_event(NEW.printer_id,'pro','printed'); end if;
 if NEW.manager_id is not null and NEW.manager_id is distinct from OLD.manager_id then perform nexus_push_private.personal_event(NEW.manager_id,'pro','assignment'); end if;
 return NEW;
exception when others then raise warning 'Nexus personal order alert failed'; return NEW;
end $function$;

CREATE OR REPLACE FUNCTION nexus_push_private.personal_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if NEW.from_staff then perform nexus_push_private.personal_event(NEW.client_id,'client','chat'); end if;
 return NEW;
exception when others then raise warning 'Nexus personal message alert failed'; return NEW;
end $function$;

CREATE OR REPLACE FUNCTION nexus_push_private.personal_machine()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if NEW.status='down' and OLD.status is distinct from NEW.status then perform nexus_push_private.personal_event(NEW.operator_id,'pro','fault'); end if;
 return NEW;
exception when others then raise warning 'Nexus personal machine alert failed'; return NEW;
end $function$;
revoke all on function public.dtf_personal_push_claim(text) from public,anon,authenticated;
grant execute on function public.dtf_personal_push_claim(text) to service_role;
revoke all on function nexus_push_private.personal_event(uuid,text,text) from public,anon,authenticated;
revoke all on function nexus_push_private.personal_order() from public,anon,authenticated;
revoke all on function nexus_push_private.personal_message() from public,anon,authenticated;
revoke all on function nexus_push_private.personal_machine() from public,anon,authenticated;
revoke all on function nexus_push_private.personal_roll() from public,anon,authenticated;
drop trigger if exists nexus_personal_order on public.dtf_orders;
create trigger nexus_personal_order after update on public.dtf_orders for each row execute function nexus_push_private.personal_order();
drop trigger if exists nexus_personal_message on public.dtf_messages;
create trigger nexus_personal_message after insert on public.dtf_messages for each row execute function nexus_push_private.personal_message();
drop trigger if exists nexus_personal_machine on public.dtf_machines;
create trigger nexus_personal_machine after update on public.dtf_machines for each row execute function nexus_push_private.personal_machine();
drop trigger if exists nexus_personal_roll on public.dtf_rolls;
create trigger nexus_personal_roll after update on public.dtf_rolls for each row execute function nexus_push_private.personal_roll();
select cron.schedule('dtf-personal-push-cleanup','17 3 * * *',$job$delete from nexus_push_private.personal_tickets where expires_at<now(); delete from public.dtf_personal_push_events where created_at<now()-interval '7 days';$job$);
commit;
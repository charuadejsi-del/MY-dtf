-- The per-minute job also wakes the worker while an automatic invitation is still waiting.
create or replace function public.dtf_gmail_ingest_cron()
 returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare u text; k text;
begin
  if not exists (
    select 1 from dtf_gmail_connections c
    where c.watch_history_id is not null
      and (c.ingest_lease_until is null or c.ingest_lease_until < now())
      and (c.ingest_backfilled_at is null or exists (
        select 1 from dtf_gmail_push_events e
        where e.mailbox = c.mailbox and e.processed_at is null and e.received_at > now() - interval '7 days')
      or exists (
        select 1 from dtf_gmail_auto a join dtf_gmail_inbox i on i.mailbox = c.mailbox
          and i.sent_at >= greatest(a.since, now() - interval '6 days')
        where a.id = 1 and a.enabled and i.sender <> c.mailbox and i.sender !~* '(no-?reply|@wetransfer\.com|@google\.com)'
          and not exists (select 1 from dtf_gmail_onboarding o where o.sender = i.sender)
          and not exists (select 1 from auth.users x where lower(x.email) = i.sender)
          and (select count(*) from dtf_gmail_onboarding d
               where d.created_at >= date_trunc('day', now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers') < a.daily_cap))
  ) then return; end if;
  select coalesce(functions_url, '') into u from dtf_ship_config where id = 1;
  select cron_key into k from dtf_gmail_cron_config where id = 1;
  if coalesce(u, '') = '' or k is null then return; end if;
  perform net.http_post(
    url := rtrim(u, '/') || '/dtf-gmail-watch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', k),
    body := '{"job":"ingest"}'::jsonb);
end $function$;

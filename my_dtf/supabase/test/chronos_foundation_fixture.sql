-- Isolated fixture copied without alteration from commit 0d790d525b2874b9953520fbebeb7c9ace9143a9
-- 172 NEXUS CHRONOS — foundation (additive only).
-- ZKTeco attendance events, private PIN links, revocable station identity,
-- source mode and a deterministic projection into work sessions.
-- Default mode is LEGACY: PIN clock-in, dtf_attendance, dtf_require_shift and
-- NEXUS PAYROLL are untouched. Sessions built here have no payroll effect.
-- No personal data in this file. No DROP, no TRUNCATE, no change to existing objects.

create schema if not exists nexus_chronos_private;
revoke all on schema nexus_chronos_private from public, anon, authenticated;

create table if not exists nexus_chronos_private.config(
  id boolean primary key default true check (id),
  mode text not null default 'LEGACY' check (mode in ('LEGACY','SHADOW','ZKTECO_ONLY')),
  cutover_at timestamptz,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
insert into nexus_chronos_private.config default values on conflict do nothing;

create table if not exists nexus_chronos_private.stations(
  id uuid primary key default gen_random_uuid(),
  device_serial text not null check (device_serial ~ '^[A-Za-z0-9]{6,32}$'),
  label text not null check (length(label) between 1 and 60),
  token_hash bytea not null unique,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid,
  last_seen_at timestamptz,
  last_event_at timestamptz,
  health jsonb
);
create unique index if not exists chronos_one_active_station
  on nexus_chronos_private.stations(device_serial) where revoked_at is null;

-- A PIN without a valid link is historical: its events are kept but never projected.
create table if not exists nexus_chronos_private.pin_links(
  id bigint generated always as identity primary key,
  device_serial text not null check (device_serial ~ '^[A-Za-z0-9]{6,32}$'),
  pin text not null check (pin ~ '^[0-9A-Za-z_-]{1,32}$'),
  worker_id uuid references public.dtf_profiles(id),
  label text check (label is null or length(label) between 1 and 80),
  valid_from date not null,
  valid_to date,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to >= valid_from),
  check (worker_id is not null or label is not null)
);
create index if not exists chronos_links_pin on nexus_chronos_private.pin_links(device_serial, pin, valid_from);

create table if not exists nexus_chronos_private.events(
  id bigint generated always as identity primary key,
  event_key text not null unique check (event_key ~ '^[a-f0-9]{64}$'),
  station_id uuid references nexus_chronos_private.stations(id),
  device_serial text not null,
  pin text not null,
  punched_at timestamptz not null,
  local_day date not null,
  status smallint not null,
  verify smallint not null,
  source text not null check (source in ('adms','historical','manual')),
  ignored boolean not null default false,
  note text,
  actor uuid,
  received_at timestamptz not null default now(),
  unique (device_serial, pin, punched_at, status, verify)
);
create index if not exists chronos_events_pin_time on nexus_chronos_private.events(device_serial, pin, punched_at);
create index if not exists chronos_events_received on nexus_chronos_private.events(received_at);

create table if not exists nexus_chronos_private.sessions(
  id bigint generated always as identity primary key,
  device_serial text not null,
  pin text not null,
  worker_id uuid,
  work_day date not null,
  seq smallint not null,
  in_event bigint not null references nexus_chronos_private.events(id),
  out_event bigint references nexus_chronos_private.events(id),
  in_at timestamptz not null,
  out_at timestamptz,
  minutes integer,
  state text not null check (state in ('open','closed','anomaly')),
  issue text,
  built_at timestamptz not null default now(),
  unique (device_serial, pin, work_day, seq)
);
create index if not exists chronos_sessions_pin_in on nexus_chronos_private.sessions(device_serial, pin, in_at);
create index if not exists chronos_sessions_day on nexus_chronos_private.sessions(work_day);

create table if not exists nexus_chronos_private.anomalies(
  id bigint generated always as identity primary key,
  device_serial text not null,
  pin text not null,
  work_day date not null,
  ref_at timestamptz not null,
  kind text not null,
  severity text not null check (severity in ('info','review')),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  resolution text,
  unique (device_serial, pin, ref_at, kind)
);
create index if not exists chronos_anomalies_day on nexus_chronos_private.anomalies(work_day) where resolved_at is null;

create table if not exists nexus_chronos_private.audit(
  id bigint generated always as identity primary key,
  actor uuid,
  kind text not null,
  payload jsonb not null default '{}',
  at timestamptz not null default now()
);

alter table nexus_chronos_private.config enable row level security;
alter table nexus_chronos_private.stations enable row level security;
alter table nexus_chronos_private.pin_links enable row level security;
alter table nexus_chronos_private.events enable row level security;
alter table nexus_chronos_private.sessions enable row level security;
alter table nexus_chronos_private.anomalies enable row level security;
alter table nexus_chronos_private.audit enable row level security;
revoke all on all tables in schema nexus_chronos_private from public, anon, authenticated;

-- ───────────── private helpers ─────────────

create or replace function nexus_chronos_private.require_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if public.dtf_my_role()::text is distinct from 'admin' then
    raise exception 'admin_only' using errcode = '42501';
  end if;
end $$;

create or replace function nexus_chronos_private.station_by_token(p_token text)
returns nexus_chronos_private.stations language plpgsql stable security definer set search_path = '' as $$
declare s nexus_chronos_private.stations;
begin
  if p_token is null or length(p_token) not between 40 and 128 then
    raise exception 'station_denied' using errcode = '28000';
  end if;
  select * into s from nexus_chronos_private.stations
   where token_hash = pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8')) and revoked_at is null;
  if s.id is null then raise exception 'station_denied' using errcode = '28000'; end if;
  return s;
end $$;

create or replace function nexus_chronos_private.add_anomaly(
  p_serial text, p_pin text, p_day date, p_at timestamptz, p_kind text, p_severity text, p_detail jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into nexus_chronos_private.anomalies(device_serial, pin, work_day, ref_at, kind, severity, detail)
  values (p_serial, p_pin, p_day, p_at, p_kind, p_severity, coalesce(p_detail, '{}'))
  on conflict do nothing;
$$;

create or replace function nexus_chronos_private.link_at(p_serial text, p_pin text, p_day date)
returns nexus_chronos_private.pin_links language sql stable security definer set search_path = '' as $$
  select * from nexus_chronos_private.pin_links
   where device_serial = p_serial and pin = p_pin and valid_from <= p_day
     and (valid_to is null or valid_to >= p_day)
   order by valid_from desc limit 1;
$$;

-- ZKTeco status: 0 check-in, 1 check-out, 2 break-out, 3 break-in, 4 OT-in, 5 OT-out.
-- Statuses are only used to flag inconsistencies, never to invent a pairing.
create or replace function nexus_chronos_private.emit(
  p_serial text, p_pin text, p_uses_status boolean,
  p_in_id bigint, p_in_at timestamptz, p_in_status smallint, p_in_day date,
  p_out_id bigint, p_out_at timestamptz, p_out_status smallint)
returns void language plpgsql security definer set search_path = '' as $$
declare l nexus_chronos_private.pin_links; v_state text; v_issue text; v_min integer; v_seq smallint;
begin
  l := nexus_chronos_private.link_at(p_serial, p_pin, p_in_day);
  select coalesce(max(seq), 0) + 1 into v_seq from nexus_chronos_private.sessions
   where device_serial = p_serial and pin = p_pin and work_day = p_in_day;
  if p_out_id is null then
    if now() - p_in_at <= interval '16 hours' then v_state := 'open';
    else v_state := 'anomaly'; v_issue := 'missing_out'; end if;
  else
    v_min := floor(extract(epoch from p_out_at - p_in_at) / 60)::integer;
    if v_min > 720 then v_state := 'anomaly'; v_issue := 'too_long'; else v_state := 'closed'; end if;
  end if;
  insert into nexus_chronos_private.sessions(device_serial, pin, worker_id, work_day, seq, in_event, out_event, in_at, out_at, minutes, state, issue)
  values (p_serial, p_pin, l.worker_id, p_in_day, v_seq, p_in_id, p_out_id, p_in_at, p_out_at, v_min, v_state, v_issue);
  if v_issue is not null then
    perform nexus_chronos_private.add_anomaly(p_serial, p_pin, p_in_day, p_in_at, v_issue, 'review',
      jsonb_build_object('in_event', p_in_id, 'out_event', p_out_id, 'minutes', v_min));
  end if;
  -- 255 = audited manual correction, neutral for status checks.
  if p_uses_status and (p_in_status not in (0,3,4,255) or (p_out_id is not null and p_out_status not in (1,2,5,255))) then
    perform nexus_chronos_private.add_anomaly(p_serial, p_pin, p_in_day, p_in_at, 'status_mismatch', 'info',
      jsonb_build_object('in_event', p_in_id, 'out_event', p_out_id));
  end if;
end $$;

-- Deterministic rebuild of one PIN from the session that contains p_from.
-- Handles duplicates, late and out-of-order events and work past midnight.
-- A pairing gap over 16 h never forms a session; no exit time is ever invented.
create or replace function nexus_chronos_private.rebuild(p_serial text, p_pin text, p_from timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_anchor timestamptz := p_from;
  s record; e record;
  v_has_in boolean := false; v_prev timestamptz;
  v_in_id bigint; v_in_at timestamptz; v_in_status smallint; v_in_day date;
  v_uses_status boolean; v_worker uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos:' || p_serial || ':' || p_pin, 0));
  select * into s from nexus_chronos_private.sessions
   where device_serial = p_serial and pin = p_pin and in_at <= p_from
   order by in_at desc limit 1;
  if s.id is not null and (s.out_at is null or s.out_at >= p_from - interval '60 seconds') then
    v_anchor := s.in_at;
  end if;

  -- Never rewrite a day inside a saved payroll period: flag it for a controlled adjustment.
  select l.worker_id into v_worker from nexus_chronos_private.pin_links l
   where l.device_serial = p_serial and l.pin = p_pin and l.worker_id is not null
     and l.valid_from <= (p_from at time zone 'Africa/Algiers')::date
     and (l.valid_to is null or l.valid_to >= (v_anchor at time zone 'Africa/Algiers')::date)
     and exists (select 1 from nexus_payroll_private.periods p
                  where p.worker_id = l.worker_id
                    and p.to_day >= (v_anchor at time zone 'Africa/Algiers')::date
                    and p.from_day <= (p_from at time zone 'Africa/Algiers')::date)
   limit 1;
  if v_worker is not null then
    perform nexus_chronos_private.add_anomaly(p_serial, p_pin, (p_from at time zone 'Africa/Algiers')::date, p_from,
      'closed_period', 'review', jsonb_build_object('worker_id', v_worker));
    return;
  end if;

  delete from nexus_chronos_private.sessions where device_serial = p_serial and pin = p_pin and in_at >= v_anchor;
  delete from nexus_chronos_private.anomalies
   where device_serial = p_serial and pin = p_pin and ref_at >= v_anchor and resolved_at is null and kind <> 'closed_period';

  select exists (select 1 from nexus_chronos_private.events
                  where device_serial = p_serial and pin = p_pin and not ignored and status <> 0)
    into v_uses_status;

  for e in
    select ev.id, ev.punched_at, ev.status, ev.local_day
      from nexus_chronos_private.events ev
     where ev.device_serial = p_serial and ev.pin = p_pin and not ev.ignored and ev.punched_at >= v_anchor
       and (nexus_chronos_private.link_at(ev.device_serial, ev.pin, ev.local_day)).id is not null
     order by ev.punched_at, ev.id
  loop
    if v_prev is not null and e.punched_at - v_prev < interval '60 seconds' then
      perform nexus_chronos_private.add_anomaly(p_serial, p_pin, e.local_day, e.punched_at, 'rapid_punch', 'info',
        jsonb_build_object('event', e.id));
      continue;
    end if;
    v_prev := e.punched_at;
    if not v_has_in then
      v_has_in := true; v_in_id := e.id; v_in_at := e.punched_at; v_in_status := e.status; v_in_day := e.local_day;
      continue;
    end if;
    if e.punched_at - v_in_at > interval '16 hours' then
      perform nexus_chronos_private.emit(p_serial, p_pin, v_uses_status, v_in_id, v_in_at, v_in_status, v_in_day, null, null, null);
      v_in_id := e.id; v_in_at := e.punched_at; v_in_status := e.status; v_in_day := e.local_day;
      continue;
    end if;
    perform nexus_chronos_private.emit(p_serial, p_pin, v_uses_status, v_in_id, v_in_at, v_in_status, v_in_day, e.id, e.punched_at, e.status);
    v_has_in := false;
  end loop;
  if v_has_in then
    perform nexus_chronos_private.emit(p_serial, p_pin, v_uses_status, v_in_id, v_in_at, v_in_status, v_in_day, null, null, null);
  end if;
end $$;

-- ───────────── station RPCs (anon key + station token) ─────────────

create or replace function public.chronos_ingest(p_token text, p_events jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  st nexus_chronos_private.stations; it jsonb; r record;
  v_key text; v_pin text; v_at timestamptz; v_status integer; v_verify integer; v_source text; v_id bigint;
  v_results jsonb := '[]'; v_affected jsonb := '{}';
  v_stored integer := 0; v_dup integer := 0; v_rej integer := 0;
begin
  st := nexus_chronos_private.station_by_token(p_token);
  if p_events is null or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) not between 1 and 500 then
    raise exception 'invalid_batch' using errcode = '22023';
  end if;
  for it in select value from jsonb_array_elements(p_events) loop
    v_key := it->>'key'; v_id := null;
    begin
      v_pin := it->>'pin';
      v_source := coalesce(it->>'source', 'adms');
      if coalesce(v_key, '') !~ '^[a-f0-9]{64}$' then raise exception 'bad_key'; end if;
      if coalesce(it->>'serial', '') <> st.device_serial then raise exception 'bad_serial'; end if;
      if coalesce(v_pin, '') !~ '^[0-9A-Za-z_-]{1,32}$' then raise exception 'bad_pin'; end if;
      if v_source not in ('adms', 'historical') then raise exception 'bad_source'; end if;
      v_at := (it->>'at')::timestamptz;
      v_status := coalesce((it->>'status')::integer, -1);
      v_verify := coalesce((it->>'verify')::integer, -1);
      if v_status not between 0 and 255 or v_verify not between 0 and 255 then raise exception 'bad_status'; end if;
      if v_at is null or v_at > now() + interval '1 day' or v_at < timestamptz '2020-01-01 00:00:00+00' then raise exception 'bad_time'; end if;
      insert into nexus_chronos_private.events(event_key, station_id, device_serial, pin, punched_at, local_day, status, verify, source)
      values (v_key, st.id, st.device_serial, v_pin, v_at, (v_at at time zone 'Africa/Algiers')::date, v_status, v_verify, v_source)
      on conflict do nothing returning id into v_id;
      if v_id is null then
        v_dup := v_dup + 1; v_results := v_results || jsonb_build_object('key', v_key, 'state', 'duplicate');
      else
        v_stored := v_stored + 1; v_results := v_results || jsonb_build_object('key', v_key, 'state', 'stored');
        if not (v_affected ? v_pin) or (v_affected->>v_pin)::timestamptz > v_at then
          v_affected := jsonb_set(v_affected, array[v_pin], to_jsonb(v_at));
        end if;
      end if;
    exception when others then
      v_rej := v_rej + 1;
      v_results := v_results || jsonb_build_object('key', v_key, 'state', 'rejected', 'reason', left(sqlerrm, 40));
    end;
  end loop;
  -- Events are committed even if a projection fails; the failure becomes an explicit anomaly.
  for r in select key, value from jsonb_each_text(v_affected) loop
    begin
      perform nexus_chronos_private.rebuild(st.device_serial, r.key, r.value::timestamptz);
    exception when others then
      perform nexus_chronos_private.add_anomaly(st.device_serial, r.key, (r.value::timestamptz at time zone 'Africa/Algiers')::date,
        r.value::timestamptz, 'projection_error', 'review', jsonb_build_object('error', left(sqlerrm, 120)));
    end;
  end loop;
  update nexus_chronos_private.stations
     set last_seen_at = now(), last_event_at = case when v_stored > 0 then now() else last_event_at end
   where id = st.id;
  return jsonb_build_object('stored', v_stored, 'duplicate', v_dup, 'rejected', v_rej, 'results', v_results, 'server_time', now());
end $$;

create or replace function public.chronos_station_health(p_token text, p_health jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare st nexus_chronos_private.stations;
begin
  st := nexus_chronos_private.station_by_token(p_token);
  if p_health is null or jsonb_typeof(p_health) <> 'object' or pg_catalog.pg_column_size(p_health) > 4096 then
    raise exception 'invalid_health' using errcode = '22023';
  end if;
  update nexus_chronos_private.stations
     set last_seen_at = now(), health = p_health || jsonb_build_object('received_at', now())
   where id = st.id;
  return jsonb_build_object('mode', (select mode from nexus_chronos_private.config), 'server_time', now());
end $$;

-- ───────────── admin RPCs ─────────────

create or replace function public.chronos_station_enroll(p_serial text, p_label text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_token text; v_id uuid;
begin
  perform nexus_chronos_private.require_admin();
  if coalesce(p_serial, '') !~ '^[A-Za-z0-9]{6,32}$' or length(trim(coalesce(p_label, ''))) not between 1 and 60 then
    raise exception 'invalid_station' using errcode = '22023';
  end if;
  -- 244 random bits from the server CSPRNG; only the hash is stored.
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update nexus_chronos_private.stations set revoked_at = now(), revoked_by = auth.uid()
   where device_serial = p_serial and revoked_at is null;
  insert into nexus_chronos_private.stations(device_serial, label, token_hash, created_by)
  values (p_serial, trim(p_label), pg_catalog.sha256(pg_catalog.convert_to(v_token, 'UTF8')), auth.uid())
  returning id into v_id;
  insert into nexus_chronos_private.audit(actor, kind, payload)
  values (auth.uid(), 'station_enroll', jsonb_build_object('station', v_id, 'serial', p_serial));
  return v_token;
end $$;

create or replace function public.chronos_station_revoke(p_station uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform nexus_chronos_private.require_admin();
  update nexus_chronos_private.stations set revoked_at = now(), revoked_by = auth.uid()
   where id = p_station and revoked_at is null;
  if not found then raise exception 'station_not_found'; end if;
  insert into nexus_chronos_private.audit(actor, kind, payload)
  values (auth.uid(), 'station_revoke', jsonb_build_object('station', p_station));
end $$;

create or replace function public.chronos_link_set(p_serial text, p_pin text, p_worker uuid, p_label text, p_from date)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  perform nexus_chronos_private.require_admin();
  if coalesce(p_serial, '') !~ '^[A-Za-z0-9]{6,32}$' or coalesce(p_pin, '') !~ '^[0-9A-Za-z_-]{1,32}$' or p_from is null then
    raise exception 'invalid_link' using errcode = '22023';
  end if;
  if p_label is not null and length(trim(p_label)) not between 1 and 80 then raise exception 'invalid_label' using errcode = '22023'; end if;
  if p_worker is null and p_label is null then raise exception 'label_required' using errcode = '22023'; end if;
  if p_worker is not null and not exists (select 1 from public.dtf_profiles where id = p_worker and active and role::text <> 'client') then
    raise exception 'worker_invalid' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos-link:' || p_serial, 0));
  if p_worker is not null and exists (select 1 from nexus_chronos_private.pin_links
       where device_serial = p_serial and worker_id = p_worker and pin <> p_pin and (valid_to is null or valid_to >= p_from)) then
    raise exception 'worker_already_linked' using errcode = '23505';
  end if;
  if exists (select 1 from nexus_chronos_private.pin_links where device_serial = p_serial and pin = p_pin and valid_from >= p_from) then
    raise exception 'link_overlap' using errcode = '23505';
  end if;
  update nexus_chronos_private.pin_links set valid_to = p_from - 1
   where device_serial = p_serial and pin = p_pin and (valid_to is null or valid_to >= p_from);
  insert into nexus_chronos_private.pin_links(device_serial, pin, worker_id, label, valid_from, created_by)
  values (p_serial, p_pin, p_worker, nullif(trim(p_label), ''), p_from, auth.uid()) returning id into v_id;
  insert into nexus_chronos_private.audit(actor, kind, payload)
  values (auth.uid(), 'link_set', jsonb_build_object('link', v_id, 'serial', p_serial, 'pin', p_pin, 'worker', p_worker, 'from', p_from));
  perform nexus_chronos_private.rebuild(p_serial, p_pin, (p_from::timestamp at time zone 'Africa/Algiers'));
  return v_id;
end $$;

create or replace function public.chronos_link_end(p_serial text, p_pin text, p_to date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform nexus_chronos_private.require_admin();
  update nexus_chronos_private.pin_links set valid_to = p_to
   where device_serial = p_serial and pin = p_pin and valid_to is null and valid_from <= p_to;
  if not found then raise exception 'link_not_found'; end if;
  insert into nexus_chronos_private.audit(actor, kind, payload)
  values (auth.uid(), 'link_end', jsonb_build_object('serial', p_serial, 'pin', p_pin, 'to', p_to));
  perform nexus_chronos_private.rebuild(p_serial, p_pin, ((p_to + 1)::timestamp at time zone 'Africa/Algiers'));
end $$;

-- ZKTECO_ONLY stays locked in this migration: it needs the validated cutover phase
-- (server-side guards on PIN clock-in, work gate and payroll source).
create or replace function public.chronos_set_mode(p_mode text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform nexus_chronos_private.require_admin();
  if p_mode not in ('LEGACY', 'SHADOW') then
    raise exception 'mode_locked' using errcode = '42501', detail = 'ZKTECO_ONLY requires the validated cutover migration';
  end if;
  update nexus_chronos_private.config set mode = p_mode, changed_by = auth.uid(), changed_at = now();
  insert into nexus_chronos_private.audit(actor, kind, payload) values (auth.uid(), 'mode', jsonb_build_object('mode', p_mode));
  return p_mode;
end $$;

create or replace function public.chronos_punch_add(p_serial text, p_pin text, p_at timestamptz, p_reason text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_day date := (p_at at time zone 'Africa/Algiers')::date;
begin
  perform nexus_chronos_private.require_admin();
  if p_at is null or p_at > now() or length(trim(coalesce(p_reason, ''))) not between 3 and 200 then
    raise exception 'invalid_correction' using errcode = '22023';
  end if;
  if (nexus_chronos_private.link_at(p_serial, p_pin, v_day)).id is null then raise exception 'pin_not_linked' using errcode = '22023'; end if;
  insert into nexus_chronos_private.events(event_key, device_serial, pin, punched_at, local_day, status, verify, source, note, actor)
  values (encode(pg_catalog.sha256(pg_catalog.convert_to('manual:' || gen_random_uuid()::text, 'UTF8')), 'hex'),
          p_serial, p_pin, p_at, v_day, 255, 255, 'manual', trim(p_reason), auth.uid())
  returning id into v_id;
  insert into nexus_chronos_private.audit(actor, kind, payload)
  values (auth.uid(), 'punch_add', jsonb_build_object('event', v_id, 'serial', p_serial, 'pin', p_pin, 'at', p_at, 'reason', trim(p_reason)));
  perform nexus_chronos_private.rebuild(p_serial, p_pin, p_at);
  return v_id;
end $$;

create or replace function public.chronos_punch_ignore(p_event bigint, p_ignore boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare e nexus_chronos_private.events;
begin
  perform nexus_chronos_private.require_admin();
  if p_ignore is null or length(trim(coalesce(p_reason, ''))) not between 3 and 200 then raise exception 'invalid_correction' using errcode = '22023'; end if;
  update nexus_chronos_private.events set ignored = p_ignore, note = trim(p_reason), actor = auth.uid()
   where id = p_event returning * into e;
  if e.id is null then raise exception 'event_not_found'; end if;
  insert into nexus_chronos_private.audit(actor, kind, payload)
  values (auth.uid(), 'punch_ignore', jsonb_build_object('event', p_event, 'ignored', p_ignore, 'reason', trim(p_reason)));
  perform nexus_chronos_private.rebuild(e.device_serial, e.pin, e.punched_at);
end $$;

create or replace function public.chronos_anomaly_resolve(p_id bigint, p_resolution text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform nexus_chronos_private.require_admin();
  if length(trim(coalesce(p_resolution, ''))) not between 3 and 200 then raise exception 'invalid_resolution' using errcode = '22023'; end if;
  update nexus_chronos_private.anomalies set resolved_at = now(), resolved_by = auth.uid(), resolution = trim(p_resolution)
   where id = p_id and resolved_at is null;
  if not found then raise exception 'anomaly_not_found'; end if;
  insert into nexus_chronos_private.audit(actor, kind, payload)
  values (auth.uid(), 'anomaly_resolve', jsonb_build_object('anomaly', p_id, 'resolution', trim(p_resolution)));
end $$;

create or replace function public.chronos_dashboard(p_day date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := coalesce(p_day, public.dtf_today());
begin
  perform nexus_chronos_private.require_admin();
  return jsonb_build_object(
    'mode', (select mode from nexus_chronos_private.config),
    'server_time', now(),
    'day', d,
    'stations', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'serial', s.device_serial, 'label', s.label,
        'last_seen_at', s.last_seen_at, 'last_event_at', s.last_event_at, 'health', s.health,
        'online', coalesce(s.last_seen_at > now() - interval '3 minutes', false)) order by s.created_at), '[]')
      from nexus_chronos_private.stations s where s.revoked_at is null),
    'roster', (select coalesce(jsonb_agg(x.o order by x.o->>'name'), '[]') from (
      select jsonb_build_object(
        'serial', l.device_serial, 'pin', l.pin, 'worker_id', l.worker_id,
        'name', coalesce(p.full_name, l.label), 'has_account', l.worker_id is not null,
        'sessions', (select coalesce(jsonb_agg(jsonb_build_object(
            'in_at', se.in_at, 'out_at', se.out_at, 'minutes', se.minutes, 'state', se.state, 'issue', se.issue,
            'stale', se.state = 'open' and now() - se.in_at > interval '16 hours') order by se.seq), '[]')
          from nexus_chronos_private.sessions se where se.device_serial = l.device_serial and se.pin = l.pin and se.work_day = d),
        'closed_minutes', (select coalesce(sum(se.minutes), 0) from nexus_chronos_private.sessions se
          where se.device_serial = l.device_serial and se.pin = l.pin and se.work_day = d and se.state = 'closed'),
        'open_since', (select se.in_at from nexus_chronos_private.sessions se
          where se.device_serial = l.device_serial and se.pin = l.pin and se.state = 'open'
            and now() - se.in_at <= interval '16 hours' order by se.in_at desc limit 1),
        'last_punch', (select max(ev.punched_at) from nexus_chronos_private.events ev
          where ev.device_serial = l.device_serial and ev.pin = l.pin and not ev.ignored),
        'anomalies', (select count(*) from nexus_chronos_private.anomalies an
          where an.device_serial = l.device_serial and an.pin = l.pin and an.work_day = d and an.resolved_at is null and an.severity = 'review')
      ) o
      from nexus_chronos_private.pin_links l
      left join public.dtf_profiles p on p.id = l.worker_id
      where l.valid_from <= d and (l.valid_to is null or l.valid_to >= d)) x),
    'anomalies', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', an.id, 'serial', an.device_serial, 'pin', an.pin, 'kind', an.kind, 'severity', an.severity,
        'ref_at', an.ref_at, 'detail', an.detail) order by an.ref_at), '[]')
      from (select * from nexus_chronos_private.anomalies
             where work_day = d and resolved_at is null order by ref_at limit 200) an),
    'unlinked_events_7d', (select count(*) from nexus_chronos_private.events ev
      where ev.received_at > now() - interval '7 days'
        and (nexus_chronos_private.link_at(ev.device_serial, ev.pin, ev.local_day)).id is null)
  );
end $$;

create or replace function public.chronos_events(p_day date, p_serial text default null, p_pin text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform nexus_chronos_private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'serial', e.device_serial, 'pin', e.pin, 'at', e.punched_at, 'status', e.status, 'verify', e.verify,
      'source', e.source, 'ignored', e.ignored, 'note', e.note, 'received_at', e.received_at,
      'linked', (nexus_chronos_private.link_at(e.device_serial, e.pin, e.local_day)).id is not null) order by e.punched_at), '[]')
    from (select * from nexus_chronos_private.events
           where local_day = p_day and (p_serial is null or device_serial = p_serial) and (p_pin is null or pin = p_pin)
           order by punched_at limit 2000) e);
end $$;

-- ───────────── privileges ─────────────
revoke all on all functions in schema nexus_chronos_private from public, anon, authenticated;
revoke all on function public.chronos_ingest(text, jsonb) from public;
revoke all on function public.chronos_station_health(text, jsonb) from public;
revoke all on function public.chronos_station_enroll(text, text) from public, anon;
revoke all on function public.chronos_station_revoke(uuid) from public, anon;
revoke all on function public.chronos_link_set(text, text, uuid, text, date) from public, anon;
revoke all on function public.chronos_link_end(text, text, date) from public, anon;
revoke all on function public.chronos_set_mode(text) from public, anon;
revoke all on function public.chronos_punch_add(text, text, timestamptz, text) from public, anon;
revoke all on function public.chronos_punch_ignore(bigint, boolean, text) from public, anon;
revoke all on function public.chronos_anomaly_resolve(bigint, text) from public, anon;
revoke all on function public.chronos_dashboard(date) from public, anon;
revoke all on function public.chronos_events(date, text, text) from public, anon;
grant execute on function public.chronos_ingest(text, jsonb) to anon, authenticated;
grant execute on function public.chronos_station_health(text, jsonb) to anon, authenticated;
grant execute on function public.chronos_station_enroll(text, text) to authenticated;
grant execute on function public.chronos_station_revoke(uuid) to authenticated;
grant execute on function public.chronos_link_set(text, text, uuid, text, date) to authenticated;
grant execute on function public.chronos_link_end(text, text, date) to authenticated;
grant execute on function public.chronos_set_mode(text) to authenticated;
grant execute on function public.chronos_punch_add(text, text, timestamptz, text) to authenticated;
grant execute on function public.chronos_punch_ignore(bigint, boolean, text) to authenticated;
grant execute on function public.chronos_anomaly_resolve(bigint, text) to authenticated;
grant execute on function public.chronos_dashboard(date) to authenticated;
grant execute on function public.chronos_events(date, text, text) to authenticated;

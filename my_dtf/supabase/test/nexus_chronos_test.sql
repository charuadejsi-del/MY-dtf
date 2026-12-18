-- NEXUS CHRONOS tests — synthetic data only (serial TESTCHRONO01, pins 901-999).
-- Run after 172 inside one transaction; the final statement aborts it on purpose,
-- so nothing persists. Success = error text 'CHRONOS_TESTS_PASSED'.

create temporary table t_ctx(k text primary key, v text) on commit drop;

do $$
declare v_admin uuid; v_printer uuid;
begin
  select id into v_admin from public.dtf_profiles where role::text = 'admin' and active order by created_at limit 1;
  select id into v_printer from public.dtf_profiles where role::text = 'printer' and active order by created_at limit 1;
  if v_admin is null or v_printer is null then raise exception 'fixture: need one admin and one printer profile'; end if;
  insert into t_ctx values ('admin', v_admin::text), ('printer', v_printer::text),
    ('attendance_before', (select count(*)::text from public.dtf_attendance)),
    ('payroll_days_before', (select count(*)::text from nexus_payroll_private.days));
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
end $$;

-- helper: a synthetic ATTLOG event as the collector sends it
create or replace function pg_temp.ev(p_pin text, p_local text, p_status int default 0, p_serial text default 'TESTCHRONO01')
returns jsonb language sql as $$
  select jsonb_build_object(
    'key', encode(sha256(convert_to(p_serial || '|' || p_pin || '|' || p_local || '|' || p_status, 'UTF8')), 'hex'),
    'serial', p_serial, 'pin', p_pin, 'at', ((p_local || '+01')::timestamptz), 'status', p_status, 'verify', 1, 'source', 'adms');
$$;
create or replace function pg_temp.tok() returns text language sql as $$ select v from t_ctx where k = 'token' $$;
create or replace function pg_temp.mins(p_pin text, p_day date) returns int language sql as $$
  select coalesce(sum(minutes), 0)::int from nexus_chronos_private.sessions
   where device_serial = 'TESTCHRONO01' and pin = p_pin and work_day = p_day and state = 'closed' $$;
create or replace function pg_temp.nsess(p_pin text, p_day date, p_state text default null) returns int language sql as $$
  select count(*)::int from nexus_chronos_private.sessions
   where device_serial = 'TESTCHRONO01' and pin = p_pin and work_day = p_day and (p_state is null or state = p_state) $$;
create or replace function pg_temp.nanom(p_pin text, p_kind text) returns int language sql as $$
  select count(*)::int from nexus_chronos_private.anomalies
   where device_serial = 'TESTCHRONO01' and pin = p_pin and kind = p_kind and resolved_at is null $$;

do $$
declare v_tok text; r jsonb; v_link bigint; v_ok boolean; v_ev bigint; v_dash jsonb;
begin
  -- F/E: default mode is LEGACY
  if (select mode from nexus_chronos_private.config) <> 'LEGACY' then raise exception 'T00 default mode not LEGACY'; end if;

  -- enrolment returns a one-time token, only its hash is stored
  v_tok := public.chronos_station_enroll('TESTCHRONO01', 'Test station');
  if length(v_tok) <> 64 then raise exception 'T01 token length'; end if;
  if exists (select 1 from nexus_chronos_private.stations where token_hash = convert_to(v_tok, 'UTF8')) then raise exception 'T01 plaintext token stored'; end if;
  insert into t_ctx values ('token', v_tok);

  -- links: 901 synthetic employee without account, 903 linked to a real staff profile
  perform public.chronos_link_set('TESTCHRONO01', '901', null, 'Synthetic A', '2026-11-01');
  perform public.chronos_link_set('TESTCHRONO01', '903', (select v::uuid from t_ctx where k = 'printer'), null, '2026-11-01');

  -- C01/C02/C03/C05/D02/D03: day with a break and an accidental double punch
  r := public.chronos_ingest(v_tok, jsonb_build_array(
    pg_temp.ev('901', '2026-12-01 08:00:00'), pg_temp.ev('901', '2026-12-01 08:00:30'),
    pg_temp.ev('901', '2026-12-01 12:00:00'), pg_temp.ev('901', '2026-12-01 13:00:00'),
    pg_temp.ev('901', '2026-12-01 16:30:00')));
  if (r->>'stored')::int <> 5 then raise exception 'T02 stored %', r; end if;
  if pg_temp.nsess('901', '2026-12-01', 'closed') <> 2 or pg_temp.mins('901', '2026-12-01') <> 450 then
    raise exception 'T02 sessions % minutes %', pg_temp.nsess('901', '2026-12-01', 'closed'), pg_temp.mins('901', '2026-12-01'); end if;
  if pg_temp.nanom('901', 'rapid_punch') <> 1 then raise exception 'T02 rapid punch not flagged'; end if;

  -- B06: the same batch retransmitted 100 times never multiplies hours
  for i in 1..100 loop
    r := public.chronos_ingest(v_tok, jsonb_build_array(
      pg_temp.ev('901', '2026-12-01 08:00:00'), pg_temp.ev('901', '2026-12-01 08:00:30'),
      pg_temp.ev('901', '2026-12-01 12:00:00'), pg_temp.ev('901', '2026-12-01 13:00:00'),
      pg_temp.ev('901', '2026-12-01 16:30:00')));
    if (r->>'duplicate')::int <> 5 or (r->>'stored')::int <> 0 then raise exception 'T03 retransmission %', r; end if;
  end loop;
  if pg_temp.mins('901', '2026-12-01') <> 450 or (select count(*) from nexus_chronos_private.events where pin = '901' and local_day = '2026-12-01') <> 5 then
    raise exception 'T03 double counting'; end if;

  -- B07: out-of-order delivery
  perform public.chronos_ingest(v_tok, jsonb_build_array(pg_temp.ev('901', '2026-12-02 16:00:00')));
  perform public.chronos_ingest(v_tok, jsonb_build_array(pg_temp.ev('901', '2026-12-02 08:00:00')));
  if pg_temp.nsess('901', '2026-12-02', 'closed') <> 1 or pg_temp.mins('901', '2026-12-02') <> 480 then raise exception 'T04 out of order'; end if;

  -- C08/C09: night work across midnight is never cut at midnight
  perform public.chronos_ingest(v_tok, jsonb_build_array(pg_temp.ev('901', '2026-12-03 22:00:00'), pg_temp.ev('901', '2026-12-04 06:00:00')));
  if pg_temp.mins('901', '2026-12-03') <> 480 or pg_temp.nsess('901', '2026-12-04') <> 0 then raise exception 'T05 night work'; end if;

  -- C06 then late arrival of the missing exit: anomaly first, never an invented exit
  perform public.chronos_ingest(v_tok, jsonb_build_array(pg_temp.ev('901', '2026-12-05 08:00:00')));
  if pg_temp.nsess('901', '2026-12-05', 'anomaly') <> 1 or pg_temp.nanom('901', 'missing_out') <> 1 then raise exception 'T06 missing out'; end if;
  if exists (select 1 from nexus_chronos_private.sessions where pin = '901' and work_day = '2026-12-05' and out_at is not null) then raise exception 'T06 invented exit'; end if;
  perform public.chronos_ingest(v_tok, jsonb_build_array(pg_temp.ev('901', '2026-12-05 17:00:00')));
  if pg_temp.mins('901', '2026-12-05') <> 540 or pg_temp.nanom('901', 'missing_out') <> 0 then raise exception 'T06 late exit reconciliation'; end if;

  -- abnormally long duration is never counted automatically
  perform public.chronos_ingest(v_tok, jsonb_build_array(pg_temp.ev('901', '2026-12-06 06:00:00'), pg_temp.ev('901', '2026-12-06 20:00:00')));
  if pg_temp.mins('901', '2026-12-06') <> 0 or pg_temp.nanom('901', 'too_long') <> 1 then raise exception 'T07 too long'; end if;

  -- status hints: a device using statuses flags inconsistent pairs
  perform public.chronos_ingest(v_tok, jsonb_build_array(pg_temp.ev('901', '2026-12-07 08:00:00', 1), pg_temp.ev('901', '2026-12-07 12:00:00', 0)));
  if pg_temp.nanom('901', 'status_mismatch') < 1 then raise exception 'T08 status mismatch'; end if;

  -- C10: unknown/historical PIN is kept but never projected
  r := public.chronos_ingest(v_tok, jsonb_build_array(pg_temp.ev('999', '2026-12-01 08:00:00'), pg_temp.ev('999', '2026-12-01 16:00:00')));
  if (r->>'stored')::int <> 2 or pg_temp.nsess('999', '2026-12-01') <> 0 then raise exception 'T09 unlinked pin'; end if;

  -- validation: foreign serial, bad time, bad key are rejected individually
  r := public.chronos_ingest(v_tok, jsonb_build_array(
    pg_temp.ev('901', '2026-12-08 08:00:00', 0, 'OTHERSERIAL1'),
    jsonb_build_object('key', repeat('a', 64), 'serial', 'TESTCHRONO01', 'pin', '901', 'at', now() + interval '3 days', 'status', 0, 'verify', 1),
    jsonb_build_object('key', 'nothex', 'serial', 'TESTCHRONO01', 'pin', '901', 'at', now(), 'status', 0, 'verify', 1)));
  if (r->>'rejected')::int <> 3 or (r->>'stored')::int <> 0 then raise exception 'T10 validation %', r; end if;

  -- D08: late event inside a saved payroll period never rewrites it
  insert into nexus_payroll_private.periods(worker_id, from_day, to_day, snapshot, actor)
  values ((select v::uuid from t_ctx where k = 'printer'), '2026-11-10', '2026-11-10', '{}', (select v::uuid from t_ctx where k = 'admin'));
  perform public.chronos_ingest(v_tok, jsonb_build_array(pg_temp.ev('903', '2026-11-10 08:00:00'), pg_temp.ev('903', '2026-11-10 16:00:00')));
  if pg_temp.nsess('903', '2026-11-10') <> 0 or pg_temp.nanom('903', 'closed_period') < 1 then raise exception 'T11 closed period'; end if;

  -- C14: audited manual correction and ignore
  v_ev := public.chronos_punch_add('TESTCHRONO01', '901', '2026-12-09 08:00:00+01', 'Oubli de pointage confirmé');
  perform public.chronos_punch_add('TESTCHRONO01', '901', '2026-12-09 15:00:00+01', 'Oubli de pointage confirmé');
  if pg_temp.mins('901', '2026-12-09') <> 420 then raise exception 'T12 manual punches'; end if;
  perform public.chronos_punch_ignore(v_ev, true, 'Pointage saisi par erreur');
  if pg_temp.mins('901', '2026-12-09') <> 0 or pg_temp.nsess('901', '2026-12-09', 'anomaly') <> 1 then raise exception 'T12 ignore'; end if;
  if (select count(*) from nexus_chronos_private.audit where kind in ('punch_add', 'punch_ignore')) <> 3 then raise exception 'T12 audit'; end if;

  -- E: modes — SHADOW allowed, ZKTECO_ONLY locked until the cutover phase
  perform public.chronos_set_mode('SHADOW');
  v_ok := false;
  begin perform public.chronos_set_mode('ZKTECO_ONLY'); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'T13 ZKTECO_ONLY must be locked'; end if;
  perform public.chronos_set_mode('LEGACY');

  -- dashboard
  v_dash := public.chronos_dashboard('2026-12-01');
  if jsonb_array_length(v_dash->'roster') < 2 or (v_dash->>'unlinked_events_7d')::int < 2 then raise exception 'T14 dashboard %', v_dash; end if;

  -- link rules: one worker cannot hold two PINs on the same device
  v_ok := false;
  begin perform public.chronos_link_set('TESTCHRONO01', '904', (select v::uuid from t_ctx where k = 'printer'), null, '2026-12-01');
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'T15 duplicate worker link accepted'; end if;

  -- F02/F04: invalid and revoked tokens are denied
  v_ok := false;
  begin perform public.chronos_ingest(repeat('0', 64), jsonb_build_array(pg_temp.ev('901', '2026-12-10 08:00:00'))); exception when others then v_ok := sqlerrm = 'station_denied'; end;
  if not v_ok then raise exception 'T16 invalid token'; end if;
  perform public.chronos_station_revoke((select id from nexus_chronos_private.stations where device_serial = 'TESTCHRONO01' and revoked_at is null));
  v_ok := false;
  begin perform public.chronos_ingest(v_tok, jsonb_build_array(pg_temp.ev('901', '2026-12-10 08:00:00'))); exception when others then v_ok := sqlerrm = 'station_denied'; end;
  if not v_ok then raise exception 'T16 revoked token'; end if;

  -- G: legacy attendance and payroll untouched
  if (select count(*)::text from public.dtf_attendance) <> (select v from t_ctx where k = 'attendance_before')
     or (select count(*)::text from nexus_payroll_private.days) <> (select v from t_ctx where k = 'payroll_days_before') then
    raise exception 'T17 legacy data modified'; end if;
end $$;

-- F09/F10/F11: anonymous and non-admin access
do $$
declare v_ok boolean;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select v from t_ctx where k = 'printer'), 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', (select v from t_ctx where k = 'printer'), true);
  v_ok := false;
  begin perform public.chronos_dashboard(null); exception when others then v_ok := sqlerrm = 'admin_only'; end;
  if not v_ok then raise exception 'T18 non-admin dashboard'; end if;
  v_ok := false;
  begin perform public.chronos_station_enroll('TESTCHRONO02', 'x'); exception when others then v_ok := sqlerrm = 'admin_only'; end;
  if not v_ok then raise exception 'T18 non-admin enroll'; end if;
end $$;

set role anon;
do $$
declare v_ok boolean;
begin
  v_ok := false;
  begin perform public.chronos_dashboard(null); exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'T19 anon dashboard'; end if;
  v_ok := false;
  begin perform count(*) from nexus_chronos_private.events; exception when insufficient_privilege then v_ok := true; end;
  if not v_ok then raise exception 'T19 anon private schema'; end if;
  v_ok := false;
  begin perform public.chronos_ingest(repeat('0', 64), '[]'); exception when others then v_ok := sqlerrm = 'station_denied'; end;
  if not v_ok then raise exception 'T19 anon ingest must reach token check'; end if;
end $$;
reset role;

do $$ begin raise exception 'CHRONOS_TESTS_PASSED'; end $$;

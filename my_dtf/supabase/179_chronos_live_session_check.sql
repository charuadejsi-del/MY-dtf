-- 179 · NEXUS CHRONOS — the live payroll test checks the completed session itself.
-- Before: a real closed ADMS session was refused when the same worker had reopened a session later that day
-- (the day stays "review" until the final exit). Now the session is judged on its own:
-- closed, 1..720 min, both punches real ADMS (never manual), not ignored, received within 24 h,
-- station online and synced, worker linked for payroll, no open review anomaly on that session.
-- Payroll day rules (chronos_days) are unchanged.

create or replace function nexus_payroll_private.chronos_live_session()
 returns bigint language sql stable security definer set search_path to ''
as $function$
 select s.id from nexus_chronos_private.sessions s
 join nexus_chronos_private.events i on i.id=s.in_event
 join nexus_chronos_private.events o on o.id=s.out_event
 join nexus_chronos_private.stations st on st.id=i.station_id and st.id=o.station_id and st.revoked_at is null
 join nexus_payroll_private.chronos_links() l on l.link_id=(nexus_chronos_private.link_at(s.device_serial,s.pin,s.work_day)).id
 where s.state='closed' and s.issue is null and s.minutes between 1 and 720
   and s.minutes=floor(extract(epoch from s.out_at-s.in_at)/60)::integer
   and i.source='adms' and o.source='adms' and not i.ignored and not o.ignored
   and i.punched_at=s.in_at and o.punched_at=s.out_at
   and i.device_serial=s.device_serial and o.device_serial=s.device_serial and i.pin=s.pin and o.pin=s.pin
   and i.punched_at>=now()-interval '24 hours' and o.punched_at<=now()
   and i.received_at>=now()-interval '24 hours' and o.received_at>=now()-interval '24 hours'
   and st.last_seen_at>now()-interval '3 minutes' and st.device_serial=s.device_serial
   and not exists (select 1 from nexus_chronos_private.anomalies a
                   where a.device_serial=s.device_serial and a.pin=s.pin and a.resolved_at is null and a.severity='review'
                     and a.ref_at between s.in_at and s.out_at)
 order by s.out_at desc limit 1;
$function$;

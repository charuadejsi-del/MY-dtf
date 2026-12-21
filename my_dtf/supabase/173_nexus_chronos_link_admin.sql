-- 173 NEXUS CHRONOS — admin linking from the web page (additive only).
-- chronos_pins: every PIN seen on the device with its current link.
-- chronos_link_correct: fix who a PIN belongs to over its whole current link period (audited, projection rebuilt).

create or replace function public.chronos_pins()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform nexus_chronos_private.require_admin();
  return (select coalesce(jsonb_agg(x.o order by x.n, x.o->>'serial', x.o->>'pin'), '[]') from (
    select (case when e.pin ~ '^\d+$' then e.pin::numeric else 1e33::numeric end) n,
      jsonb_build_object('serial', e.device_serial, 'pin', e.pin, 'punches', count(*),
        'first_at', min(e.punched_at), 'last_at', max(e.punched_at),
        'link', (select jsonb_build_object('id', l.id, 'worker_id', l.worker_id, 'label', l.label, 'name', coalesce(p.full_name, l.label), 'valid_from', l.valid_from)
                   from nexus_chronos_private.pin_links l left join public.dtf_profiles p on p.id = l.worker_id
                  where l.device_serial = e.device_serial and l.pin = e.pin and l.valid_to is null
                  order by l.valid_from desc limit 1)) o
    from nexus_chronos_private.events e
    where e.source <> 'manual'
    group by e.device_serial, e.pin) x);
end $$;

create or replace function public.chronos_link_correct(p_serial text, p_pin text, p_worker uuid, p_label text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare l nexus_chronos_private.pin_links; v_from date; v_old_worker uuid; v_old_label text; v_label text := nullif(trim(coalesce(p_label, '')), '');
begin
  perform nexus_chronos_private.require_admin();
  if coalesce(p_serial, '') !~ '^[A-Za-z0-9]{6,32}$' or coalesce(p_pin, '') !~ '^[0-9A-Za-z_-]{1,32}$' then
    raise exception 'invalid_link' using errcode = '22023';
  end if;
  if v_label is not null and length(v_label) > 80 then raise exception 'invalid_label' using errcode = '22023'; end if;
  if p_worker is null and v_label is null then raise exception 'label_required' using errcode = '22023'; end if;
  if p_worker is not null and not exists (select 1 from public.dtf_profiles where id = p_worker and active and role::text <> 'client') then
    raise exception 'worker_invalid' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos-link:' || p_serial, 0));
  if not exists (select 1 from nexus_chronos_private.events where device_serial = p_serial and pin = p_pin and source <> 'manual') then
    raise exception 'pin_not_found' using errcode = '22023';
  end if;
  if (select mode from nexus_chronos_private.config limit 1) not in ('LEGACY','SHADOW') then
    raise exception 'link_mode_locked' using errcode = '42501';
  end if;
  select * into l from nexus_chronos_private.pin_links
   where device_serial = p_serial and pin = p_pin and valid_to is null order by valid_from desc limit 1 for update;
  if l.id is null then
    select min(local_day) into v_from from nexus_chronos_private.events where device_serial = p_serial and pin = p_pin and source <> 'manual';
    if exists (select 1 from nexus_chronos_private.pin_links where device_serial = p_serial and pin = p_pin and valid_to >= v_from) then
      raise exception 'link_overlap' using errcode = '23505';
    end if;
  else
    v_from := l.valid_from; v_old_worker := l.worker_id; v_old_label := l.label;
  end if;
  if p_worker is not null and exists (select 1 from nexus_chronos_private.pin_links
       where device_serial = p_serial and worker_id = p_worker and pin <> p_pin and (valid_to is null or valid_to >= v_from)) then
    raise exception 'worker_already_linked' using errcode = '23505';
  end if;
  if l.id is null then
    insert into nexus_chronos_private.pin_links(device_serial, pin, worker_id, label, valid_from, created_by)
    values (p_serial, p_pin, p_worker, v_label, v_from, auth.uid()) returning * into l;
  else
    update nexus_chronos_private.pin_links set worker_id = p_worker, label = v_label where id = l.id;
  end if;
  insert into nexus_chronos_private.audit(actor, kind, payload)
  values (auth.uid(), 'link_correct', jsonb_build_object('link', l.id, 'serial', p_serial, 'pin', p_pin,
    'old_worker', v_old_worker, 'old_label', v_old_label, 'worker', p_worker, 'label', v_label, 'from', v_from));
  -- Sessions take the new owner through the rebuild; saved payroll periods stay untouched (rebuild flags them).
  perform nexus_chronos_private.rebuild(p_serial, p_pin, (v_from::timestamp at time zone 'Africa/Algiers'));
  return l.id;
end $$;

revoke all on function public.chronos_pins() from public, anon;
revoke all on function public.chronos_link_correct(text, text, uuid, text) from public, anon;
grant execute on function public.chronos_pins() to authenticated;
grant execute on function public.chronos_link_correct(text, text, uuid, text) to authenticated;

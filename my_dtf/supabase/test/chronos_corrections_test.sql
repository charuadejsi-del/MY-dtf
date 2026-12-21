-- 178 · audited corrections. Synthetic data only; run inside a transaction that is always rolled back.
do $t$
declare adm uuid := current_setting('test.admin')::uuid; w uuid := gen_random_uuid(); lid bigint; v jsonb; r record; n int; ok boolean;
begin
  perform set_config('request.jwt.claim.sub', adm::text, true);
  insert into nexus_chronos_private.personnel(id, full_name, job, created_by) values (w, 'TEST WORKER', 'test', adm);
  insert into nexus_chronos_private.pin_links(device_serial, pin, label, valid_from, created_by) values ('ZZTEST', '999', 'TEST WORKER', '2026-12-01', adm) returning id into lid;
  insert into nexus_chronos_private.personnel_links(link_id, personnel_id, actor) values (lid, w, adm);
  insert into nexus_chronos_private.events(event_key, device_serial, pin, punched_at, local_day, status, verify, source)
  values (encode(sha256(convert_to('t-in-10','UTF8')),'hex'), 'ZZTEST', '999', '2026-12-10 07:00Z', '2026-12-10', 255, 1, 'historical'),
         (encode(sha256(convert_to('t-in-11','UTF8')),'hex'), 'ZZTEST', '999', '2026-12-11 07:00Z', '2026-12-11', 255, 1, 'historical'),
         (encode(sha256(convert_to('t-in-12','UTF8')),'hex'), 'ZZTEST', '999', '2026-12-12 07:00Z', '2026-12-12', 255, 1, 'historical');
  perform nexus_chronos_private.rebuild('ZZTEST', '999', '2026-12-10 06:00Z');

  -- 1. missing exit -> review
  select * into r from nexus_payroll_private.chronos_days('2026-12-10', '2026-12-10', w);
  if not r.review then raise exception 'T1 missing exit should be review'; end if;
  -- 2. audited manual exit -> counted
  perform public.chronos_punch_add('ZZTEST', '999', '2026-12-10 16:00Z', 'نسي بصمة الخروج');
  select * into r from nexus_payroll_private.chronos_days('2026-12-10', '2026-12-10', w);
  if r.review or r.minutes <> 540 then raise exception 'T2 expected 540 counted, got % review %', r.minutes, r.review; end if;
  -- 3. drawer detail
  v := public.chronos_worker_day(w, '2026-12-10');
  if jsonb_array_length(v->0->'events') <> 2 or v->0->'sessions'->0->>'state' <> 'closed' or (v->0->>'locked')::boolean then raise exception 'T3 detail wrong %', v; end if;
  -- 4. duplicate refused
  begin perform public.chronos_punch_add('ZZTEST', '999', '2026-12-10 16:00:30Z', 'مكرر'); raise exception 'T4 duplicate accepted';
  exception when others then if sqlerrm <> 'duplicate_punch' then raise; end if; end;
  -- 5. reason required
  begin perform public.chronos_punch_add('ZZTEST', '999', '2026-12-10 18:00Z', ' '); raise exception 'T5 empty reason accepted';
  exception when others then if sqlerrm <> 'invalid_correction' then raise; end if; end;
  -- 6. manual without actor never counts
  update nexus_chronos_private.events set actor = null where source = 'manual' and device_serial = 'ZZTEST';
  select * into r from nexus_payroll_private.chronos_days('2026-12-10', '2026-12-10', w);
  if r.minutes <> 0 or not r.review then raise exception 'T6 unaudited manual counted'; end if;
  update nexus_chronos_private.events set actor = adm where source = 'manual' and device_serial = 'ZZTEST';
  -- 7. close a day without hours
  n := public.chronos_day_close('ZZTEST', '999', '2026-12-11', 'غياب بعد الدخول');
  if n <> 1 then raise exception 'T7 expected 1 punch cancelled, got %', n; end if;
  select count(*) into n from nexus_payroll_private.chronos_days('2026-12-11', '2026-12-11', w) d where d.review or d.minutes > 0;
  if n <> 0 then raise exception 'T7 day still pending'; end if;
  -- 8. ignore then restore
  select (e->>'id')::bigint into lid from jsonb_array_elements(public.chronos_worker_day(w, '2026-12-10')->0->'events') e where e->>'source' = 'manual';
  perform public.chronos_punch_ignore(lid, true, 'خطأ');
  select * into r from nexus_payroll_private.chronos_days('2026-12-10', '2026-12-10', w);
  if not r.review then raise exception 'T8 ignored exit still counted'; end if;
  perform public.chronos_punch_ignore(lid, false, 'إرجاع');
  select * into r from nexus_payroll_private.chronos_days('2026-12-10', '2026-12-10', w);
  if r.minutes <> 540 then raise exception 'T8 restore failed'; end if;
  -- 9. saved payroll period locks corrections
  insert into nexus_payroll_private.worker_identity(id, personnel_id) values (w, w) on conflict do nothing;
  insert into nexus_payroll_private.periods(worker_id, from_day, to_day, snapshot, actor) values (w, '2026-12-12', '2026-12-12', '{}', adm);
  begin perform public.chronos_punch_add('ZZTEST', '999', '2026-12-12 15:00Z', 'تصحيح'); raise exception 'T9 locked day corrected';
  exception when others then if sqlerrm <> 'closed_period' then raise; end if; end;
  begin perform public.chronos_day_close('ZZTEST', '999', '2026-12-12', 'إغلاق'); raise exception 'T9 locked day closed';
  exception when others then if sqlerrm <> 'closed_period' then raise; end if; end;
  if not (public.chronos_worker_day(w, '2026-12-12')->0->>'locked')::boolean then raise exception 'T9 lock not reported'; end if;
  -- 10. non-admin refused
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  begin perform public.chronos_worker_day(w, '2026-12-10'); raise exception 'T10 non-admin read';
  exception when others then if sqlerrm <> 'admin_only' then raise; end if; end;
  begin perform public.chronos_day_close('ZZTEST', '999', '2026-12-10', 'xxx'); raise exception 'T10 non-admin close';
  exception when others then if sqlerrm <> 'admin_only' then raise; end if; end;
  raise exception 'CHRONOS_178_ALL_PASSED';
end $t$;

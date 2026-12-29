-- 243 : quatre gestes que le gérant demande à son assistant. Administrateur seulement ; p_apply = false ne fait que vérifier.

-- Le client s'est trompé de service (DTF au lieu d'UV DTF…) : la commande change de file et prend le prix du nouveau service.
create or replace function public.dtf_admin_change_service(p_order uuid, p_service text, p_expected numeric default null, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare o public.dtf_orders; s public.dtf_services; old_name text; why text; len numeric; q record; amt numeric;
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'هذه العملية للمدير فقط' using errcode='42501'; end if;
  if p_apply then select * into o from public.dtf_orders where id = p_order for update; else select * into o from public.dtf_orders where id = p_order; end if;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  select * into s from public.dtf_services where id = p_service;
  if s.id is null then raise exception 'خدمة غير معروفة'; end if;
  select name into old_name from public.dtf_services where id = coalesce(o.service_id, 'dtf');
  len := coalesce(o.final_length_cm, o.estimated_length_cm);
  select * into q from public.dtf_price(greatest(coalesce(len, 0), 0), o.client_id, s.id);
  amt := case when o.price_locked then o.print_amount else q.print_amount end;
  why := case
    when coalesce(o.service_id, 'dtf') = s.id then 'الطلبية في هذه الخدمة أصلاً'
    when not s.active then 'هذه الخدمة موقوفة في الإعدادات'
    when nexus_group_private.is_draft(o.id) then 'الزبون لم يؤكد جميع ملفات الطلبية بعد'
    when o.order_type <> 'print' then 'طلبية السلع تتغير من صفحتها'
    when o.status::text in ('cancelled','rejected') then 'الطلبية ملغاة'
    when o.status::text not in ('new','in_design','ready_to_print') then 'بدأت طباعتها، لا يمكن تغيير الخدمة'
    when o.opt_cut or o.opt_material is not null then 'عليها خيار القصّ أو المادة. غيّرها من صفحتها'
    when o.reward_gross_amount is not null then 'على هذه الطلبية تخفيض مكافأة'
    when exists (select 1 from public.dtf_invoice_orders z join public.dtf_invoices v on v.id = z.invoice_id where z.order_id = o.id and v.status = 'locked') then 'الطلبية في فاتورة مقفلة'
    when exists (select 1 from nexus_quality_private.recovery_jobs where order_id = o.id) then 'طلبية استرجاع؛ راجع الجودة'
    when coalesce(len, 0) <= 0 then 'طول الطلبية غير محدد. حدّد المتراج أولاً'
    when coalesce(q.price_per_meter, 0) <= 0 then 'سعر المتر غير محدد لهذه الخدمة'
    when amt + coalesce(o.delivery_fee, 0) < coalesce(o.amount_paid, 0) then 'السعر الجديد أقل من المدفوع (' || trim_scale(o.amount_paid) || ' دج)'
  end;
  if p_apply then
    if why is not null then raise exception '%', why; end if;
    if p_expected is distinct from amt then raise exception 'تغيّر السعر إلى % دج، اطلب العملية من جديد', trim_scale(amt); end if;
    perform set_config('dtf.price_note', 'الخدمة: ' || s.name || ' — السعر: ' || trim_scale(amt) || ' دج', true);
    if o.price_locked then update public.dtf_orders set service_id = s.id, machine_id = null where id = o.id;
    else update public.dtf_orders set service_id = s.id, machine_id = null, price_per_meter = q.price_per_meter, billed_meters = q.billed_meters, print_amount = amt where id = o.id; end if;
    perform set_config('dtf.price_note', '', true);
    insert into public.dtf_order_events(order_id, actor_id, from_status, to_status, note)
    values (o.id, auth.uid(), o.status, o.status, left('الخدمة: ' || coalesce(old_name, '—') || ' → ' || s.name || '، السعر ' || trim_scale(coalesce(o.print_amount, 0)) || ' → ' || trim_scale(amt) || ' دج، غيّرها المدير', 900));
  end if;
  return jsonb_build_object('why', why, 'from', old_name, 'to', s.name, 'service', s.id, 'old_amount', o.print_amount, 'amount', amt, 'meters', q.billed_meters, 'price_per_meter', q.price_per_meter, 'price_kept', o.price_locked, 'choose_material', s.has_material, 'applied', p_apply);
end $$;

-- Heure d'entrée ou de sortie corrigée : l'ancien pointage est mis de côté (jamais effacé), le nouveau porte le motif.
create or replace function public.dtf_admin_punch_set(p_worker uuid, p_day date, p_which text, p_time time, p_reason text default null, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare l record; s record; t record; old_id bigint; at_ timestamptz; n int := 0; why text; res jsonb; reason text := left(coalesce(nullif(trim(p_reason), ''), 'تصحيح من المدير'), 200); tz constant text := 'Africa/Algiers';
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'هذه العملية للمدير فقط' using errcode='42501'; end if;
  if p_worker is null or p_day is null or p_time is null or p_which is null or p_which not in ('in','out') then raise exception 'عملية غير صالحة'; end if;
  if length(reason) < 3 then reason := 'تصحيح من المدير'; end if;
  select k.device_serial, k.pin into l from nexus_payroll_private.chronos_links() k
   where k.worker_id = p_worker and k.valid_from <= p_day and (k.valid_to is null or k.valid_to >= p_day)
   order by exists (select 1 from nexus_chronos_private.sessions x where x.device_serial = k.device_serial and x.pin = k.pin and x.work_day = p_day) desc, k.valid_from desc limit 1;
  if l.pin is null then return jsonb_build_object('why', 'بصمة هذا العامل غير مربوطة في هذا اليوم', 'applied', false); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos:' || l.device_serial || ':' || l.pin, 0));
  select count(*) into n from nexus_chronos_private.sessions x where x.device_serial = l.device_serial and x.pin = l.pin and x.work_day = p_day;
  if p_which = 'in' then select * into s from nexus_chronos_private.sessions x where x.device_serial = l.device_serial and x.pin = l.pin and x.work_day = p_day order by x.in_at limit 1;
  else select * into s from nexus_chronos_private.sessions x where x.device_serial = l.device_serial and x.pin = l.pin and x.work_day = p_day order by x.in_at desc limit 1; end if;
  at_ := (p_day + p_time) at time zone tz;
  if p_which = 'out' and s.in_at is not null and at_ <= s.in_at then at_ := ((p_day + 1) + p_time) at time zone tz; end if;
  why := case
    when p_day > (now() at time zone tz)::date or at_ > now() then 'هذا الوقت لم يأتِ بعد'
    when p_day < (now() at time zone tz)::date - 62 then 'هذا اليوم قديم جدًا'
    when nexus_chronos_private.day_locked(l.device_serial, l.pin, p_day) then 'أجرة هذا اليوم مدفوعة ومقفلة'
    when p_which = 'out' and s.in_at is null then 'لا يوجد دخول في هذا اليوم. سجّل الدخول أولاً'
    when p_which = 'out' and at_ - s.in_at > interval '16 hours' then 'بين الدخول وهذا الخروج أكثر من 16 ساعة'
    when p_which = 'in' and s.out_at is not null and at_ >= s.out_at then 'هذا الدخول بعد الخروج'
    when p_which = 'in' and s.in_at is not null and date_trunc('minute', s.in_at) = at_ then 'الدخول مسجّل في هذا الوقت أصلاً'
    when p_which = 'out' and s.out_at is not null and date_trunc('minute', s.out_at) = at_ then 'الخروج مسجّل في هذا الوقت أصلاً' end;
  if why is null then
    begin
      old_id := case p_which when 'in' then s.in_event else s.out_event end;
      if old_id is not null then perform public.chronos_punch_ignore(old_id, true, reason); end if;
      perform public.chronos_punch_add(l.device_serial, l.pin, at_, reason);
      select * into t from nexus_chronos_private.sessions x where x.device_serial = l.device_serial and x.pin = l.pin and x.work_day = p_day and case p_which when 'in' then x.in_at = at_ else x.out_at = at_ end;
      if t.in_at is null then raise exception using errcode = 'P0D02', message = 'لم يُقبل هذا الوقت مع بقية بصمات اليوم. صحّحه من صفحة الحضور'; end if;
      res := jsonb_build_object('in', to_char(t.in_at at time zone tz, 'HH24:MI'), 'out', to_char(t.out_at at time zone tz, 'HH24:MI'), 'minutes', t.minutes);
      if not p_apply then raise exception using errcode = 'P0D01', message = 'essai'; end if;
    exception when sqlstate 'P0D01' then null;
      when others then if p_apply then raise; end if;
        why := case sqlerrm when 'duplicate_punch' then 'توجد بصمة أخرى في نفس الدقيقة' when 'closed_period' then 'أجرة هذا اليوم مدفوعة ومقفلة' when 'pin_not_linked' then 'بصمة هذا العامل غير مربوطة في هذا اليوم' else sqlerrm end;
    end;
  end if;
  if p_apply and why is not null then raise exception '%', why; end if;
  return jsonb_build_object('why', why, 'day', p_day, 'which', p_which, 'time', to_char(p_time, 'HH24:MI'), 'sessions', n, 'before', case when s.in_at is null then null else jsonb_build_object('in', to_char(s.in_at at time zone tz, 'HH24:MI'), 'out', to_char(s.out_at at time zone tz, 'HH24:MI'), 'minutes', s.minutes) end, 'after', res, 'applied', p_apply);
end $$;

-- Avances des 62 derniers jours d'un ouvrier, avec l'endroit d'où l'argent est sorti.
create or replace function public.dtf_admin_advances(p_worker uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'هذه العملية للمدير فقط' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'day', a.day, 'amount', a.amount, 'note', a.note, 'method', a.method, 'source', j.source, 'closed', exists (select 1 from nexus_payroll_private.periods p where p.worker_id = a.worker_id and a.day between p.from_day and p.to_day)) order by a.at desc), '[]')
    from nexus_payroll_private.advances a left join nexus_treasury_private.journal j on j.id = a.id and j.kind = 'payroll_advance'
    where a.worker_id = p_worker and a.day >= (now() at time zone 'Africa/Algiers')::date - 62);
end $$;

-- Avance saisie par erreur : l'argent revient d'où il est sorti, l'avance quitte la paie, la trace complète reste dans le journal de paie.
create or replace function public.dtf_admin_advance_void(p_advance uuid, p_reason text, p_request uuid, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare a nexus_payroll_private.advances; j nexus_treasury_private.journal; why text; reason text := left(coalesce(nullif(trim(p_reason), ''), 'سُجّل بالخطأ'), 200);
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'هذه العملية للمدير فقط' using errcode='42501'; end if;
  if p_apply then
    if p_request is null then raise exception 'عملية غير صالحة'; end if;
    if exists (select 1 from nexus_payroll_private.audit x where x.kind = 'advance_void' and x.payload->>'request' = p_request::text) then return jsonb_build_object('why', null, 'applied', true, 'same', true); end if;
    if exists (select 1 from nexus_payroll_private.advances where id = p_advance) then perform nexus_payroll_private.lock_worker((select worker_id from nexus_payroll_private.advances where id = p_advance)); end if;
  end if;
  select * into a from nexus_payroll_private.advances where id = p_advance;
  if a.id is null then why := 'هذا التسبيق غير موجود أو أُلغي من قبل';
  elsif exists (select 1 from nexus_payroll_private.periods p where p.worker_id = a.worker_id and a.day between p.from_day and p.to_day) then why := 'هذا التسبيق ضمن أجرة مدفوعة ومقفلة'; end if;
  select * into j from nexus_treasury_private.journal where id = p_advance and kind = 'payroll_advance';
  if p_apply then
    if why is not null then raise exception '%', why; end if;
    if j.id is not null then
      perform nexus_treasury_private.role_check(true); perform nexus_treasury_private.lock_ledger(); perform nexus_treasury_private.require_ready();
      if j.source = 'reception' then perform nexus_treasury_private.require_drawer(); end if;
      perform nexus_treasury_private.post(p_request, 'deposit', null, j.source, j.amount, 'إلغاء تسبيق: ' || reason, null, 'reverse:' || j.id::text);
    end if;
    delete from nexus_payroll_private.advances where id = a.id;
    insert into nexus_payroll_private.audit(worker_id, actor, kind, payload) values (a.worker_id, auth.uid(), 'advance_void', to_jsonb(a) || jsonb_build_object('reason', reason, 'request', p_request));
  end if;
  return jsonb_build_object('why', why, 'amount', a.amount, 'day', a.day, 'returns_to', j.source, 'applied', p_apply);
end $$;

-- Remarque (sans retenue sur le salaire) ou heure offerte à un ouvrier, enregistrée et approuvée en un geste.
create or replace function public.dtf_admin_worker_note(p_id uuid, p_worker uuid, p_day date, p_code text, p_minutes int, p_note text default null, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare k text; lab text; d date := p_day; why text; val bigint; note text := left(coalesce(trim(p_note), ''), 400); today date := (now() at time zone 'Africa/Algiers')::date;
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'هذه العملية للمدير فقط' using errcode='42501'; end if;
  select r.kind, r.label into k, lab from nexus_payroll_private.discipline_reasons r where r.code = p_code and r.active;
  if k is null then raise exception 'سبب غير صالح'; end if;
  if d is null then
    -- Une heure offerte se compte au tarif d'un jour réellement travaillé : le dernier jour complet et encore ouvert.
    if k = 'reward' then select x.day into d from nexus_payroll_private.chronos_days(today - 14, today, p_worker) x where not x.review and x.minutes > 0
      and not exists (select 1 from nexus_payroll_private.periods p where p.worker_id = p_worker and x.day between p.from_day and p.to_day) order by x.day desc limit 1;
      if d is null then why := 'لا يوجد يوم عمل كامل ومفتوح في آخر أسبوعين لحساب الهدية عليه'; end if;
    else d := today; end if;
  end if;
  if why is null then
    begin
      perform public.chronos_discipline_add(p_id, p_worker, d, p_code, p_minutes, note);
      perform public.chronos_discipline_decide(p_id, 'approved', case when length(note) > 0 then note else lab end);
      select e.amount into val from nexus_payroll_private.discipline_events e where e.id = p_id;
      if not p_apply then raise exception using errcode = 'P0D01', message = 'essai'; end if;
    exception when sqlstate 'P0D01' then null;
      when others then if p_apply then raise; end if; why := sqlerrm;
    end;
  end if;
  if p_apply and why is not null then raise exception '%', why; end if;
  return jsonb_build_object('why', why, 'kind', k, 'label', lab, 'day', d, 'minutes', p_minutes, 'amount', coalesce(val, 0), 'applied', p_apply);
end $$;

revoke all on function public.dtf_admin_change_service(uuid,text,numeric,boolean), public.dtf_admin_punch_set(uuid,date,text,time,text,boolean), public.dtf_admin_advances(uuid), public.dtf_admin_advance_void(uuid,text,uuid,boolean), public.dtf_admin_worker_note(uuid,uuid,date,text,int,text,boolean) from public, anon;
grant execute on function public.dtf_admin_change_service(uuid,text,numeric,boolean), public.dtf_admin_punch_set(uuid,date,text,time,text,boolean), public.dtf_admin_advances(uuid), public.dtf_admin_advance_void(uuid,text,uuid,boolean), public.dtf_admin_worker_note(uuid,uuid,date,text,int,text,boolean) to authenticated;

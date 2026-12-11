-- 119 — Machines multi-services, file partagée « أنا أعملها », options de commande (matière, couleur, découpe) et étape de découpe.

-- ========== 1. Machines multi-services ==========
alter table public.dtf_machines add column if not exists services text[] not null default '{}';
update public.dtf_machines set services = array[service_id] where service_id is not null and (services is null or cardinality(services) = 0);

create or replace function public.dtf_machine_supports(p_machine uuid, p_service text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from dtf_machines m where m.id = p_machine and (m.service_id = coalesce(p_service, 'dtf') or coalesce(p_service, 'dtf') = any(m.services)))
$$;

create or replace function public.dtf_set_machine_services(p_machine uuid, p_services text[])
returns void language plpgsql security definer set search_path to 'public' as $$
declare s text[]; cur text;
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  select array_agg(distinct x) into s from unnest(coalesce(p_services, '{}')) x where x in (select id from dtf_services);
  if s is null or cardinality(s) = 0 then raise exception 'اختر خدمة واحدة على الأقل'; end if;
  select service_id into cur from dtf_machines where id = p_machine for update;
  if not found then raise exception 'الآلة غير موجودة'; end if;
  update dtf_machines set services = s, service_id = case when cur = any(s) then cur else s[1] end where id = p_machine;
end $$;

-- L'ancienne fonction (service principal) garde la liste cohérente.
create or replace function public.dtf_set_machine_service(p_machine uuid, p_service text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  if not exists (select 1 from dtf_services where id = p_service) then raise exception 'خدمة غير معروفة'; end if;
  update dtf_machines set service_id = p_service,
    services = case when p_service = any(services) then services else array_append(services, p_service) end where id = p_machine;
end $$;

-- Remplace la comparaison « service de la machine = service de la commande » par « la machine sait faire ce service ».
create or replace function public._mig119_patch(p_fn regprocedure, p_pat text, p_rep text, p_min int default 1)
returns void language plpgsql as $$
declare src text; out text; n int;
begin
  src := pg_get_functiondef(p_fn);
  select count(*) into n from regexp_matches(src, p_pat, 'g');
  if n < p_min then raise exception '119: motif introuvable dans % : %', p_fn, p_pat; end if;
  out := regexp_replace(src, p_pat, p_rep, 'g');
  execute out;
end $$;

select public._mig119_patch('public.dtf_can_see_order(uuid)', 'm\.service_id\s*=\s*o\.service_id', 'dtf_machine_supports(m.id, o.service_id)');
select public._mig119_patch('public.dtf_work_orders()', 'm\.service_id\s*=\s*o\.service_id', 'dtf_machine_supports(m.id, o.service_id)');
select public._mig119_patch('public.dtf_industrial_queue(uuid,uuid,integer)', 'o\.service_id\s*=\s*m\.service_id', 'public.dtf_machine_supports(m.id, o.service_id)');
select public._mig119_patch('public.dtf_start_printing(uuid,uuid)', 'assigned_operator_id\s*=\s*auth\.uid\(\)\s+and\s+service_id\s*=\s*o\.service_id', 'assigned_operator_id=auth.uid() and dtf_machine_supports(id, o.service_id) and (o.machine_id is null or id=o.machine_id)');
select public._mig119_patch('public.dtf_start_printing(uuid,uuid)', 'where\s+active\s+and\s+service_id\s*=\s*o\.service_id', 'where active and dtf_machine_supports(id, o.service_id)', 2);
select public._mig119_patch('public.dtf_start_printing(uuid,uuid)', 'if\s+svc\s+is\s+distinct\s+from\s+o\.service_id', 'if not dtf_machine_supports(mid, o.service_id)');
select public._mig119_patch('public.dtf_start_printing(uuid,uuid)', 'and\s+service_id\s*=\s*svc\s+and', 'and dtf_machine_supports(mid, service_id) and');
select public._mig119_patch('public.dtf_auto_start(uuid,uuid,text,text,boolean)', 'svc\s+is\s+distinct\s+from\s+o\.service_id', 'not dtf_machine_supports(p_machine, o.service_id)');
select public._mig119_patch('public.dtf_run_order_trg()', 'where\s+id\s*=\s*new\.machine_id\s+and\s+service_id\s*=\s*o\.service_id', 'where id=new.machine_id and dtf_machine_supports(id, o.service_id)');
select public._mig119_patch('public.dtf_printexp_link(text,text,uuid)', 'where\s+id\s*=\s*mid\s+and\s+service_id\s*=\s*o\.service_id', 'where id=mid and dtf_machine_supports(id, o.service_id)');
select public._mig119_patch('public.dtf_job_order(text,text)', 'm\.service_id\s*=\s*o\.service_id', 'dtf_machine_supports(m.id, o.service_id)');
drop function public._mig119_patch(regprocedure, text, text, int);

-- ========== 2. « أنا أعملها » : réserver / rendre une commande de la file partagée ==========
alter table public.dtf_orders
  add column if not exists claimed_at timestamptz,
  add column if not exists claim_prev_machine uuid;

create or replace function public.dtf_order_claim(p_order uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare o dtf_orders; mid uuid; who text;
begin
  if dtf_my_role() is distinct from 'printer' then raise exception 'خاص بالطابع'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.status <> 'ready_to_print' then raise exception 'الطلبية لم تعد في الطابور'; end if;
  if o.needs_confirmation then raise exception 'هذه الطلبية تحتاج تأكيداً قبل الطباعة'; end if;
  if o.printer_id is not null and o.printer_id <> auth.uid() then
    who := (select full_name from dtf_profiles where id = o.printer_id);
    raise exception 'أخذها % قبلك', coalesce(who, 'طابع آخر');
  end if;
  if o.printer_id = auth.uid() then return jsonb_build_object('ok', true, 'machine_id', o.machine_id); end if;
  select id into mid from dtf_machines
  where active and assigned_operator_id = auth.uid() and dtf_machine_supports(id, o.service_id) and (o.machine_id is null or id = o.machine_id)
  order by (status in ('down','maintenance')), code limit 1;
  if mid is null then raise exception 'لا توجد آلة عندك تطبع هذه الخدمة'; end if;
  update dtf_orders set printer_id = auth.uid(), claimed_at = now(), claim_prev_machine = machine_id, machine_id = mid
  where id = p_order and status = 'ready_to_print' and printer_id is null;
  if not found then raise exception 'أخذها طابع آخر قبلك'; end if;
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), o.status, o.status, 'أنا أعملها — ' || coalesce((select full_name from dtf_profiles where id = auth.uid()), '') || ' · ' || coalesce((select name from dtf_machines where id = mid), ''));
  return jsonb_build_object('ok', true, 'machine_id', mid);
end $$;

create or replace function public.dtf_order_unclaim(p_order uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o dtf_orders;
begin
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if not (dtf_is_staff_admin() or o.printer_id = auth.uid()) then raise exception 'غير مسموح'; end if;
  if o.status <> 'ready_to_print' then raise exception 'بدأت طباعتها — لا يمكن إرجاعها'; end if;
  update dtf_orders set printer_id = null, machine_id = claim_prev_machine, claimed_at = null, claim_prev_machine = null where id = p_order;
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note) values (p_order, auth.uid(), o.status, o.status, 'أُرجعت إلى الطابور المشترك');
end $$;

-- ========== 3. Options : matière, couleur, découpe ==========
alter table public.dtf_services
  add column if not exists has_material boolean not null default false,
  add column if not exists cut_mode text not null default 'none',
  add column if not exists cut_fee numeric(12,2) not null default 0;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'dtf_services_cut_mode_chk') then
    alter table public.dtf_services add constraint dtf_services_cut_mode_chk check (cut_mode in ('none','free_single','paid'));
  end if;
end $$;
update public.dtf_services set has_material = true, cut_mode = 'paid' where id = 'autouclant25j' and cut_mode = 'none';
update public.dtf_services set cut_mode = 'free_single' where id in ('uvdtf','uvtpu') and cut_mode = 'none';

create table if not exists public.dtf_option_colors (
  id serial primary key, name text not null, hex text not null default '#000000', active boolean not null default true, sort int not null default 0
);
alter table public.dtf_option_colors enable row level security;
drop policy if exists "dtf couleurs lecture" on public.dtf_option_colors;
create policy "dtf couleurs lecture" on public.dtf_option_colors for select to authenticated using (true);
insert into public.dtf_option_colors(name, hex, sort)
select * from (values ('أسود','#111111',1),('أحمر','#D32F2F',2),('أصفر','#F9C80E',3),('أزرق','#1E63D6',4)) v(n,h,s)
where not exists (select 1 from public.dtf_option_colors);

create or replace function public.dtf_option_color_save(p_id int, p_name text, p_hex text, p_active boolean, p_sort int default 0)
returns int language plpgsql security definer set search_path to 'public' as $$
declare r int;
begin
  if not dtf_is_staff_admin() then raise exception 'غير مسموح'; end if;
  if length(trim(coalesce(p_name, ''))) < 1 then raise exception 'اكتب اسم اللون'; end if;
  if p_id is null then insert into dtf_option_colors(name, hex, active, sort) values (trim(p_name), coalesce(nullif(trim(p_hex), ''), '#000000'), coalesce(p_active, true), coalesce(p_sort, 0)) returning id into r;
  else update dtf_option_colors set name = trim(p_name), hex = coalesce(nullif(trim(p_hex), ''), hex), active = coalesce(p_active, active), sort = coalesce(p_sort, sort) where id = p_id returning id into r; end if;
  return r;
end $$;

create or replace function public.dtf_service_options_save(p_service text, p_has_material boolean, p_cut_mode text, p_cut_fee numeric)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not dtf_is_staff_admin() then raise exception 'غير مسموح'; end if;
  if p_cut_mode not in ('none','free_single','paid') then raise exception 'خيار القصّ غير صحيح'; end if;
  if coalesce(p_cut_fee, 0) < 0 then raise exception 'سعر القصّ غير صحيح'; end if;
  update dtf_services set has_material = coalesce(p_has_material, false), cut_mode = p_cut_mode, cut_fee = round(coalesce(p_cut_fee, 0), 2) where id = p_service;
  if not found then raise exception 'خدمة غير معروفة'; end if;
end $$;

alter table public.dtf_orders
  add column if not exists opt_material text,
  add column if not exists opt_color text,
  add column if not exists opt_cut boolean not null default false,
  add column if not exists opt_cut_fee numeric(12,2) not null default 0,
  add column if not exists cut_fee_applied numeric(12,2) not null default 0,
  add column if not exists opt_label text,
  add column if not exists cut_done_at timestamptz,
  add column if not exists cut_done_by uuid;

-- Le prix de découpe est toujours inclus dans print_amount : toute fonction qui recalcule le prix au mètre écrit le prix « nu », on y rajoute la découpe.
create or replace function public.dtf_order_cut_fee_trg()
returns trigger language plpgsql set search_path to 'public' as $$
declare base numeric; fee numeric;
begin
  new.opt_label := nullif(concat_ws(' · ',
    case new.opt_material when 'clear' then 'ترانسبارون' when 'matte' then 'مات' when 'gloss' then 'بريون' end,
    new.opt_color, case when new.opt_cut then 'مع القصّ' end), '');
  if new.status in ('cancelled','rejected') then new.cut_fee_applied := 0; return new; end if;
  fee := case when new.opt_cut then coalesce(new.opt_cut_fee, 0) else 0 end;
  if tg_op = 'INSERT' then base := coalesce(new.print_amount, 0);
  elsif new.print_amount is distinct from old.print_amount then base := coalesce(new.print_amount, 0);
  elsif fee is distinct from old.cut_fee_applied then base := coalesce(old.print_amount, 0) - coalesce(old.cut_fee_applied, 0);
  else return new; end if;
  new.print_amount := base + fee; new.cut_fee_applied := fee;
  return new;
end $$;
drop trigger if exists zzzz_zz_cut_fee on public.dtf_orders;
create trigger zzzz_zz_cut_fee before insert or update on public.dtf_orders for each row execute function public.dtf_order_cut_fee_trg();

-- Étape de découpe : la commande ne passe ni « جاهزة للاستلام » ni à l'expédition avant « تمّ القصّ ».
create or replace function public.dtf_order_cut_hold_trg()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if not new.opt_cut or new.cut_done_at is not null then return new; end if;
  if new.status = 'ready_pickup' and old.status is distinct from 'ready_pickup' then new.status := 'printed'; return new; end if;
  if new.status in ('shipped','delivered') and old.status is distinct from new.status then raise exception 'القصّ لم ينتهِ بعد — اضغط «تمّ القصّ» أولاً'; end if;
  if new.courier_id is not null and new.courier_id is distinct from old.courier_id then raise exception 'القصّ لم ينتهِ بعد — اضغط «تمّ القصّ» أولاً'; end if;
  return new;
end $$;
drop trigger if exists zzzz_zy_cut_hold on public.dtf_orders;
create trigger zzzz_zy_cut_hold before update on public.dtf_orders for each row execute function public.dtf_order_cut_hold_trg();

-- Le client (avant l'envoi) ou le gérant choisit les options.
create or replace function public.dtf_order_set_options(p_order uuid, p_material text, p_color text, p_cut boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare o dtf_orders; s dtf_services; files int; mat text; col text; cut boolean := coalesce(p_cut, false);
begin
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if o.client_id = auth.uid() and dtf_my_role() = 'client' then
    if o.status <> 'new' or not nexus_group_private.is_draft(o.id) then raise exception 'لا يمكن تغيير الخيارات بعد إرسال الطلبية'; end if;
  elsif not dtf_is_staff_admin() then raise exception 'غير مسموح';
  elsif o.status not in ('new','in_design','ready_to_print','printing') then raise exception 'لا يمكن تغيير الخيارات في هذه المرحلة';
  end if;
  select * into s from dtf_services where id = coalesce(o.service_id, 'dtf');
  if s.has_material then
    mat := nullif(trim(coalesce(p_material, '')), '');
    if mat is null then raise exception 'اختر نوع المادة'; end if;
    if mat not in ('clear','matte','gloss') then raise exception 'نوع المادة غير صحيح'; end if;
    if mat <> 'clear' then
      col := nullif(trim(coalesce(p_color, '')), '');
      if col is null then raise exception 'اختر اللون'; end if;
      if not exists (select 1 from dtf_option_colors where name = col and active) then raise exception 'هذا اللون غير متوفر'; end if;
    end if;
  end if;
  if cut then
    if s.cut_mode = 'none' then raise exception 'القصّ غير متاح لهذه الخدمة'; end if;
    if s.cut_mode = 'free_single' then
      select count(*) into files from dtf_order_images where order_id = p_order;
      if files <> 1 then raise exception 'القصّ متاح فقط للطلبيات ذات اللوجو الواحد (ملف واحد)'; end if;
    end if;
  end if;
  update dtf_orders set opt_material = mat, opt_color = col, opt_cut = cut,
    opt_cut_fee = case when cut and s.cut_mode = 'paid' then s.cut_fee else 0 end where id = p_order;
  select * into o from dtf_orders where id = p_order;
  return jsonb_build_object('label', o.opt_label, 'print_amount', o.print_amount, 'cut_fee', o.cut_fee_applied);
end $$;

create or replace function public.dtf_order_cut_done(p_order uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o dtf_orders;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager','printer') then raise exception 'غير مسموح'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if not o.opt_cut then raise exception 'هذه الطلبية بدون قصّ'; end if;
  if o.cut_done_at is not null then raise exception 'سُجّل القصّ من قبل'; end if;
  if o.status <> 'printed' then raise exception 'أكمل الطباعة أولاً'; end if;
  update dtf_orders set cut_done_at = now(), cut_done_by = auth.uid() where id = p_order;
  if o.delivery_mode = 'pickup' then update dtf_orders set status = 'ready_pickup' where id = p_order and status = 'printed'; end if;
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note) values (p_order, auth.uid(), o.status, o.status, 'تمّ القصّ');
  insert into dtf_notifications(user_id, order_id, title, body)
  values (o.client_id, p_order, '#' || o.code || ' — تمّ القصّ ✂️', case when o.delivery_mode = 'pickup' then 'طلبيتك جاهزة للاستلام من الورشة' else 'طلبيتك جاهزة وستُرسل إليك قريباً' end);
end $$;

-- Commandes en attente de découpe (gérant, imprimeur).
create or replace function public.dtf_cut_queue()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager','printer') then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'status', o.status, 'service', o.service_id,
      'service_name', (select name from dtf_services where id = o.service_id), 'label', o.opt_label, 'client_name', p.full_name,
      'billed_meters', o.billed_meters, 'delivery_mode', o.delivery_mode, 'files', (select count(*) from dtf_order_images where order_id = o.id)) order by o.print_finished_at nulls last, o.updated_at)
    from dtf_orders o join dtf_profiles p on p.id = o.client_id
    where o.opt_cut and o.cut_done_at is null and o.status in ('printing','printed')), '[]'::jsonb);
end $$;

-- Les options apparaissent dans les listes de travail du personnel et sur le bon.
do $mig$
declare src text;
begin
  src := pg_get_functiondef('public.dtf_work_orders_confirmation()'::regprocedure);
  if position('opt_label' in src) = 0 then
    src := regexp_replace(src, 'to_jsonb\(w\)\s*\|\|\s*dtf_confirmation_info\(w\.id\)',
      'to_jsonb(w)||dtf_confirmation_info(w.id)||(select jsonb_build_object(''service_id'', x.service_id, ''opt_label'', x.opt_label, ''opt_cut'', x.opt_cut, ''cut_done_at'', x.cut_done_at, ''claimed_at'', x.claimed_at) from dtf_orders x where x.id = w.id)', 'g');
    execute src;
  end if;
  src := pg_get_functiondef('public.dtf_slip_card(uuid)'::regprocedure);
  if position('opt_label' in src) = 0 then
    src := regexp_replace(src, '''status'',\s*o\.status\)', '''status'', o.status, ''options'', o.opt_label)');
    execute src;
  end if;
end $mig$;

revoke all on function public.dtf_set_machine_services(uuid, text[]) from public, anon;
revoke all on function public.dtf_order_claim(uuid) from public, anon;
revoke all on function public.dtf_order_unclaim(uuid) from public, anon;
revoke all on function public.dtf_option_color_save(int, text, text, boolean, int) from public, anon;
revoke all on function public.dtf_service_options_save(text, boolean, text, numeric) from public, anon;
revoke all on function public.dtf_order_set_options(uuid, text, text, boolean) from public, anon;
revoke all on function public.dtf_order_cut_done(uuid) from public, anon;
revoke all on function public.dtf_cut_queue() from public, anon;
grant execute on function public.dtf_machine_supports(uuid, text) to authenticated;
grant execute on function public.dtf_set_machine_services(uuid, text[]) to authenticated;
grant execute on function public.dtf_order_claim(uuid) to authenticated;
grant execute on function public.dtf_order_unclaim(uuid) to authenticated;
grant execute on function public.dtf_option_color_save(int, text, text, boolean, int) to authenticated;
grant execute on function public.dtf_service_options_save(text, boolean, text, numeric) to authenticated;
grant execute on function public.dtf_order_set_options(uuid, text, text, boolean) to authenticated;
grant execute on function public.dtf_order_cut_done(uuid) to authenticated;
grant execute on function public.dtf_cut_queue() to authenticated;

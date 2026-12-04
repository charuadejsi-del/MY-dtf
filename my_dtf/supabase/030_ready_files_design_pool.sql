-- 030 : fichiers prêts à imprimer (envoyés directement à l'imprimeur) et file d'attente partagée des designers.
-- Une commande « design » arrive dans « commandes disponibles » ; un designer la prend (verrou) ou la rend avec un motif.
-- Une commande « ready » (fichier prêt) part directement à l'impression ; l'imprimeur peut la renvoyer aux designers.

alter table public.dtf_orders add column if not exists order_kind text not null default 'design';
alter table public.dtf_orders drop constraint if exists dtf_orders_order_kind_check;
alter table public.dtf_orders add constraint dtf_orders_order_kind_check check (order_kind in ('design','ready'));
alter table public.dtf_orders add column if not exists return_reason text;

alter table public.dtf_order_images add column if not exists storage text not null default 'supabase';
alter table public.dtf_order_images drop constraint if exists dtf_order_images_storage_check;
alter table public.dtf_order_images add constraint dtf_order_images_storage_check check (storage in ('supabase','r2'));
alter table public.dtf_order_images add column if not exists file_name text;
alter table public.dtf_order_images add column if not exists file_size bigint;

create index if not exists dtf_orders_pool_idx on public.dtf_orders (created_at) where status = 'new' and designer_id is null;

-- Création de commande : nouveau paramètre p_kind (les anciennes applis restent compatibles grâce au défaut).
drop function if exists public.dtf_create_order(numeric, public.dtf_delivery_mode, numeric, text, text, text, text, text, text);
create or replace function public.dtf_create_order(p_estimated_length_cm numeric, p_delivery_mode public.dtf_delivery_mode, p_delivery_fee numeric,
  p_ship_name text, p_ship_phone text, p_ship_wilaya text, p_ship_commune text, p_ship_address text, p_note text, p_kind text default 'design')
returns public.dtf_orders language plpgsql security definer set search_path to 'public' as $function$
declare p record; o dtf_orders; wc int; fee numeric := 0; r dtf_ship_rates;
begin
  if dtf_my_role() is distinct from 'client' then raise exception 'Compte client requis'; end if;
  if coalesce(p_kind, 'design') not in ('design', 'ready') then raise exception 'نوع طلبية غير صالح'; end if;
  select * into p from dtf_price(p_estimated_length_cm, auth.uid());
  if p_delivery_mode <> 'pickup' then
    wc := dtf_wilaya_code(p_ship_wilaya);
    select * into r from dtf_ship_rates where wilaya_code = wc;
    fee := coalesce(case when p_delivery_mode = 'stopdesk' then r.desk else r.home end, 0);
  end if;
  insert into dtf_orders (client_id, estimated_length_cm, price_per_meter, billed_meters,
    print_amount, delivery_mode, delivery_fee, ship_name, ship_phone, ship_wilaya, ship_commune, ship_address, client_note, ship_wilaya_code, order_kind)
  values (auth.uid(), p_estimated_length_cm, p.price_per_meter, p.billed_meters, p.print_amount, p_delivery_mode, fee,
    p_ship_name, p_ship_phone, p_ship_wilaya, p_ship_commune, p_ship_address, p_note, wc, coalesce(p_kind, 'design'))
  returning * into o;
  return o;
end $function$;

-- Le client ne reçoit plus « commande reçue » quand une commande revient dans la file des designers.
create or replace function public.dtf_on_order_change() returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if tg_op = 'INSERT' then
    insert into dtf_order_events (order_id, actor_id, to_status, note) values (new.id, auth.uid(), new.status, 'création');
    return null;
  end if;
  if new.status is distinct from old.status then
    insert into dtf_order_events (order_id, actor_id, from_status, to_status) values (new.id, auth.uid(), old.status, new.status);
    if new.status <> 'new' then
      insert into dtf_notifications (user_id, order_id, title) values (new.client_id, new.id, '#' || new.code || ' — ' || dtf_status_label(new.status));
    end if;
  end if;
  if new.print_amount is distinct from old.print_amount then
    insert into dtf_notifications (user_id, order_id, title, body)
    values (new.client_id, new.id, '#' || new.code || ' — تم تحديث السعر',
            'الأمتار الحقيقية: ' || new.billed_meters || ' م — السعر: ' || new.print_amount || ' دج');
  end if;
  return null;
end $function$;

-- Prévenir tous les designers actifs (notification + réveil de l'app Pro).
create or replace function public.dtf_notify_designers(p_order uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare d record;
begin
  for d in select id from dtf_profiles where role = 'designer' and active loop
    insert into dtf_notifications (user_id, order_id, title, body) values (d.id, p_order, p_title, p_body);
    begin perform nexus_push_private.personal_event(d.id, 'pro', 'design_task'); exception when others then null; end;
  end loop;
end $function$;

-- Le client valide sa commande une fois les fichiers envoyés.
create or replace function public.dtf_submit_order(p_order uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare o dtf_orders;
begin
  select * into o from dtf_orders where id = p_order and client_id = auth.uid() for update;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if o.status <> 'new' then return; end if;
  if not exists (select 1 from dtf_order_images where order_id = p_order) then raise exception 'ارفع ملفاتك أولاً'; end if;
  if o.order_kind = 'ready' then
    update dtf_orders set status = 'ready_to_print', final_length_cm = estimated_length_cm, printer_id = null where id = p_order;
  else
    perform dtf_notify_designers(p_order, 'طلبية جديدة للتصميم #' || o.code, o.billed_meters || ' م');
  end if;
end $function$;

-- Un designer prend une commande disponible : verrou atomique, un seul designer peut la prendre.
create or replace function public.dtf_claim_order(p_order uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
begin
  if dtf_my_role() is distinct from 'designer' then raise exception 'خاص بالمصممين'; end if;
  perform dtf_require_shift();
  update dtf_orders set status = 'in_design', designer_id = auth.uid()
   where id = p_order and status = 'new' and designer_id is null and (order_kind = 'design' or return_reason is not null);
  if not found then raise exception 'أخذ مصمم آخر هذه الطلبية أو لم تعد متاحة'; end if;
end $function$;

-- Le designer rend une commande (avec motif) : elle revient dans les commandes disponibles.
create or replace function public.dtf_release_order(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare o dtf_orders; who text;
begin
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'اكتب سبب التخلي عن الطلبية'; end if;
  perform dtf_require_shift();
  update dtf_orders set status = 'new', designer_id = null
   where id = p_order and status = 'in_design' and (designer_id = auth.uid() or dtf_is_staff_admin())
  returning * into o;
  if o.id is null then raise exception 'هذه الطلبية ليست عندك'; end if;
  select split_part(full_name, ' ', 1) into who from dtf_profiles where id = auth.uid();
  update dtf_order_events set note = 'تخلّى عنها ' || coalesce(who, 'المصمم') || ' : ' || left(trim(p_reason), 300)
   where id = (select max(id) from dtf_order_events where order_id = p_order);
  insert into dtf_notifications (user_id, order_id, title, body)
  select id, p_order, 'طلبية رجعت للقائمة #' || o.code, left(trim(p_reason), 200) from dtf_profiles where role in ('admin', 'manager') and active;
  perform dtf_notify_designers(p_order, 'طلبية متاحة من جديد #' || o.code, left(trim(p_reason), 200));
end $function$;

-- L'imprimeur renvoie un fichier prêt non valide aux designers (avec motif).
create or replace function public.dtf_return_to_design(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare o dtf_orders; who text;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'اكتب سبب عدم صلاحية الملف'; end if;
  perform dtf_require_shift();
  if not dtf_can_see_order(p_order) then raise exception 'الطلبية غير متاحة لك'; end if;
  update dtf_orders set status = 'new', designer_id = null, printer_id = null, return_reason = left(trim(p_reason), 500)
   where id = p_order and status = 'ready_to_print'
  returning * into o;
  if o.id is null then raise exception 'يمكن إرجاع الطلبية قبل بدء الطباعة فقط'; end if;
  select split_part(full_name, ' ', 1) into who from dtf_profiles where id = auth.uid();
  update dtf_order_events set note = 'ملف غير صالح (' || coalesce(who, 'الطابع') || ') : ' || left(trim(p_reason), 300)
   where id = (select max(id) from dtf_order_events where order_id = p_order);
  perform dtf_notify_designers(p_order, 'ملف يحتاج تصحيح #' || o.code, left(trim(p_reason), 200));
end $function$;

-- Les designers voient aussi les commandes disponibles (et leurs images).
create or replace function public.dtf_can_see_order(p_order uuid) returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (
    select 1 from dtf_orders o
    where o.id = p_order and (
      o.client_id = auth.uid()
      or dtf_is_staff_admin()
      or (dtf_my_role() = 'designer' and (o.designer_id = auth.uid() or (o.status = 'new' and o.designer_id is null and (o.order_kind = 'design' or o.return_reason is not null))))
      or (dtf_my_role() = 'printer' and ((o.status = 'ready_to_print' and (o.printer_id is null or o.printer_id=auth.uid()) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and (o.machine_id is null or o.machine_id=m.id))) or (o.printer_id=auth.uid() and (o.status<>'printing' or dtf_industrial_machine_access(o.machine_id)))))
    )
  )
$function$;

drop function if exists public.dtf_work_orders();
create or replace function public.dtf_work_orders()
 returns table(id uuid, code bigint, status public.dtf_order_status, billed_meters numeric, estimated_length_cm numeric, final_length_cm numeric, client_note text, delivery_mode public.dtf_delivery_mode, designer_id uuid, printer_id uuid, machine_id uuid, print_started_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, client_name text, order_kind text, return_reason text)
 language plpgsql stable security definer set search_path to 'public' as $function$
#variable_conflict use_column
declare r dtf_role := dtf_my_role();
begin
  if r is null or r = 'client' then raise exception 'Réservé au personnel'; end if;
  return query
  select o.id, o.code, o.status, o.billed_meters, o.estimated_length_cm, o.final_length_cm, o.client_note,
         o.delivery_mode, o.designer_id, o.printer_id, o.machine_id, o.print_started_at, o.created_at, o.updated_at,
         split_part(p.full_name, ' ', 1), o.order_kind, o.return_reason
  from dtf_orders o join dtf_profiles p on p.id = o.client_id
  where (r = 'designer' and ((o.designer_id = auth.uid() and (o.status in ('in_design', 'ready_to_print', 'printing') or o.updated_at > now() - interval '1 day'))
                             or (o.status = 'new' and o.designer_id is null and (o.order_kind = 'design' or o.return_reason is not null))))
     or (r = 'printer' and ((o.status = 'ready_to_print' and (o.printer_id is null or o.printer_id=auth.uid()) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and (o.machine_id is null or o.machine_id=m.id)))
                            or (o.printer_id = auth.uid() and (o.status <> 'printing' and o.updated_at > now() - interval '1 day' or (o.status='printing' and dtf_industrial_machine_access(o.machine_id))))))
     or (r in ('admin', 'manager') and o.status in ('new', 'in_design', 'ready_to_print', 'printing'))
  order by o.industrial_priority desc, o.updated_at;
end $function$;

revoke all on function public.dtf_create_order(numeric, public.dtf_delivery_mode, numeric, text, text, text, text, text, text, text), public.dtf_submit_order(uuid),
  public.dtf_claim_order(uuid), public.dtf_release_order(uuid, text), public.dtf_return_to_design(uuid, text), public.dtf_work_orders(), public.dtf_notify_designers(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.dtf_create_order(numeric, public.dtf_delivery_mode, numeric, text, text, text, text, text, text, text), public.dtf_submit_order(uuid),
  public.dtf_claim_order(uuid), public.dtf_release_order(uuid, text), public.dtf_return_to_design(uuid, text), public.dtf_work_orders() to authenticated, service_role;
grant execute on function public.dtf_notify_designers(uuid, text, text) to service_role;

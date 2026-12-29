-- 247 : le gérant efface une commande pour de bon (demandé à son assistant, après sa confirmation). Administrateur seulement.
-- p_apply = false ne fait que dire ce qui partira. Il ne reste qu'une ligne privée : numéro, état, montant, qui et quand.
create schema if not exists nexus_order_delete_private;
revoke all on schema nexus_order_delete_private from public, anon, authenticated;
create table if not exists nexus_order_delete_private.log (
  order_id uuid primary key,
  code bigint not null,
  status text not null,
  amount numeric not null default 0,
  paid numeric not null default 0,
  actor uuid not null,
  at timestamptz not null default now(),
  tx bigint not null
);
-- Fichiers encore dans R2 : le navigateur du gérant les efface juste après, comme pour une commande annulée.
create table if not exists nexus_order_delete_private.files (
  key text primary key,
  code bigint not null,
  at timestamptz not null default now()
);
alter table nexus_order_delete_private.log enable row level security;
alter table nexus_order_delete_private.files enable row level security;
revoke all on all tables in schema nexus_order_delete_private from public, anon, authenticated;

-- Un paiement lié à la caisse reste protégé, sauf dans la transaction même qui efface sa commande.
create or replace function nexus_treasury_private.protect_source()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare k text;
begin
 if tg_op='DELETE' and tg_table_name='dtf_payments' then
  if exists(select 1 from nexus_order_delete_private.log d where d.order_id=old.order_id and d.tx=pg_catalog.txid_current()) then return old;end if;
 end if;
 k:=case tg_table_name when 'dtf_payments' then 'customer' when 'dtf_supplier_payments' then 'supplier' when 'dtf_supplier_purchases' then 'supplier_purchase' else 'courier' end;
 if exists(select 1 from nexus_treasury_private.journal where source_ref=k||':'||old.id) or exists(select 1 from nexus_treasury_private.pending where kind=k and source_id=old.id) then
 raise exception 'عملية مالية مرتبطة بالخزينة؛ لا يمكن تعديلها أو حذفها مباشرة';end if;
 if tg_op='DELETE' then return old;end if;return new;
end$function$;

create or replace function public.dtf_admin_order_delete(p_order uuid, p_code bigint, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare o dtf_orders; l nexus_order_delete_private.log; c nexus_rewards_private.order_credits; y record; i record; g uuid; why text; res jsonb; st text;
  open_da numeric; closed_da numeric; goods int; files int;
begin
  if auth.uid() is null or dtf_my_role()::text is distinct from 'admin' then raise exception 'مسح الطلبيات خاص بالمدير' using errcode='42501'; end if;
  if p_apply then perform nexus_treasury_private.lock_ledger(); end if;
  -- Coupure réseau après le clic : redemander le même effacement répond la même chose.
  select * into l from nexus_order_delete_private.log where order_id = p_order;
  if found and l.code = p_code then return jsonb_build_object('why', null, 'code', l.code, 'applied', true, 'again', true); end if;
  if p_apply then select * into o from dtf_orders where id = p_order for update; else select * into o from dtf_orders where id = p_order; end if;
  if o.id is null or o.code is distinct from p_code then raise exception 'الطلبية غير موجودة'; end if;
  st := o.status::text;
  why := case
    when exists (select 1 from dtf_invoice_orders z join dtf_invoices v on v.id = z.invoice_id where z.order_id = o.id and v.status = 'locked') then 'هي في فاتورة مقفلة، والفاتورة المقفلة لا تتغيّر'
    when exists (select 1 from authentic_production_requests where dtf_order_id = o.id) then 'هي طلبية من متجر AUTHENTIC'
    when exists (select 1 from nexus_rewards_private.group_allocations where order_id = o.id) then 'فيها قسيمة هدية مشتركة مع طلبيات أخرى'
  end;
  select coalesce(sum(amount) filter (where place = 'open'), 0), coalesce(sum(amount) filter (where place = 'closed'), 0) into open_da, closed_da
    from (select p.amount, nexus_treasury_private.payment_place(p.id) place from dtf_payments p where p.order_id = o.id and not exists (select 1 from dtf_payment_voids v where v.payment_id = p.id)) z;
  -- Articles de l'atelier encore réservés : ils reviennent en stock, sauf si le client est parti avec.
  select coalesce(sum(n), 0) into goods from (select greatest(-coalesce(sum(m.qty), 0), 0) n from dtf_order_items t join dtf_stock_moves m on m.order_item_id = t.id where t.order_id = o.id and t.origin = 'workshop' group by t.id) z;
  if st in ('delivered', 'shipped') then goods := 0; end if;
  select (select count(*) from dtf_order_images where order_id = o.id and storage = 'r2' and r2_deleted_at is null and storage_path is not null)
       + (select count(*) from nexus_design_private.files where order_id = o.id and deleted_at is null and object_key is not null) into files;
  res := jsonb_build_object('why', why, 'code', o.code, 'status', st, 'amount', o.print_amount, 'paid', coalesce(o.amount_paid, 0), 'drawer', open_da, 'past', closed_da,
    'driver', case when o.courier_id is not null then coalesce(o.courier_collected, 0) else 0 end, 'tracking', case when o.ship_paid_at is null then o.tracking_number end,
    'meters', coalesce(dtf_order_printed_meters(o.id), 0), 'goods', goods, 'printing', st = 'printing', 'files', files, 'applied', p_apply);
  if not p_apply then return res; end if;
  if why is not null then raise exception '%', why; end if;

  -- Argent : ce qui est encore dans la caisse ouverte en sort par une ligne inverse. Une caisse déjà clôturée ne change pas.
  for y in select p.id, p.amount from dtf_payments p where p.order_id = o.id and not exists (select 1 from dtf_payment_voids v where v.payment_id = p.id) order by p.id loop
    if nexus_treasury_private.payment_place(y.id) = 'open' then perform dtf_payment_void(o.id, y.id, y.amount, 'مسح الطلبية', gen_random_uuid()); end if;
  end loop;
  insert into nexus_order_delete_private.log(order_id, code, status, amount, paid, actor, tx) values (o.id, o.code, st, coalesce(o.print_amount, 0), coalesce(o.amount_paid, 0), auth.uid(), txid_current());

  -- Fidélité : la commande ne compte plus, le bon qu'elle retenait redevient libre.
  perform pg_advisory_xact_lock(hashtextextended('nexus-rewards:' || o.client_id::text, 0));
  perform nexus_rewards_private.release_unsettled(o.id, 'order_deleted', auth.uid());
  delete from nexus_rewards_private.redemptions where order_id = o.id;
  select group_id into g from nexus_group_private.members where order_id = o.id;
  delete from nexus_group_private.members where order_id = o.id;
  if g is not null and exists (select 1 from nexus_group_private.members where group_id = g) then g := null; end if;
  for c in select * from nexus_rewards_private.order_credits where order_id = o.id or group_id = g loop
    if c.reversed_at is null then
      update nexus_rewards_private.coupons set status = 'revoked' where cycle_id = c.cycle_id and status = 'available';
      insert into nexus_rewards_private.audit_log(client_id, actor_id, action, reason, details) values (c.client_id, auth.uid(), 'credit_reversed', 'order_deleted', jsonb_build_object('credit_id', c.id, 'cycle_id', c.cycle_id, 'code', o.code));
    end if;
    delete from nexus_rewards_private.order_credits where id = c.id;
  end loop;
  if g is not null and not exists (select 1 from nexus_rewards_private.group_redemptions where group_id = g) then delete from nexus_group_private.groups where id = g; end if;

  -- Fichiers : à effacer de R2, sauf si une autre commande utilise le même.
  insert into nexus_order_delete_private.files(key, code)
    select k, o.code from (select storage_path k from dtf_order_images where order_id = o.id and storage = 'r2' and r2_deleted_at is null and storage_path is not null
      union select object_key from nexus_design_private.files where order_id = o.id and deleted_at is null and object_key is not null) z
    where not exists (select 1 from dtf_order_images x where x.storage_path = z.k and x.order_id <> o.id)
    on conflict do nothing;
  update dtf_object_files set removed_at = coalesce(removed_at, now()) where request_id in (select id from dtf_object_requests where order_id = o.id);
  delete from dtf_object_requests where order_id = o.id;

  -- Stock des articles.
  for i in select t.id, t.variant_id, -coalesce(sum(m.qty), 0) as n_out from dtf_order_items t join dtf_stock_moves m on m.order_item_id = t.id where t.order_id = o.id and t.origin = 'workshop' group by t.id, t.variant_id order by t.variant_id loop
    if st in ('delivered', 'shipped') then continue; end if;
    if i.n_out > 0 then
      update dtf_product_variants set stock = stock + i.n_out where id = i.variant_id;
      insert into dtf_stock_moves(variant_id, kind, qty, actor_id, note) values (i.variant_id, 'return', i.n_out, auth.uid(), 'مسح الطلبية MD' || o.code);
    end if;
  end loop;
  update dtf_stock_moves set order_item_id = null where order_item_id in (select id from dtf_order_items where order_id = o.id);

  -- La matière et les mètres lus sur les machines restent comptés, sans numéro de commande.
  update dtf_supply_moves set order_id = null where order_id = o.id;
  update dtf_machine_live set tracked_order_id = null where tracked_order_id = o.id;
  update dtf_client_quotes set order_id = null where order_id = o.id;
  update dtf_pickup_bags b set lead_order = (select z.order_id from dtf_pickup_bag_orders z where z.bag_id = b.id and z.order_id <> o.id order by z.order_id limit 1)
    where b.lead_order = o.id and exists (select 1 from dtf_pickup_bag_orders z where z.bag_id = b.id and z.order_id <> o.id);
  delete from dtf_unconfirmed_print_alerts where order_id = o.id;
  delete from dtf_order_due_alerts where order_id = o.id;
  delete from dtf_printer_slip_events where order_id = o.id;
  delete from dtf_press_events where order_id = o.id;
  delete from dtf_bin_assignments where order_id = o.id;
  delete from nexus_design_private.files where order_id = o.id;
  delete from nexus_quality_private.recovery_attempts where job_id in (select id from nexus_quality_private.recovery_jobs where order_id = o.id);
  delete from nexus_quality_private.recovery_jobs where order_id = o.id;
  delete from nexus_quality_private.manual_completion_audit where order_id = o.id;
  delete from dtf_payments where order_id = o.id;
  delete from dtf_order_items where order_id = o.id;
  delete from dtf_orders where id = o.id;
  return res;
end $function$;
revoke all on function public.dtf_admin_order_delete(uuid, bigint, boolean) from public, anon;
grant execute on function public.dtf_admin_order_delete(uuid, bigint, boolean) to authenticated;

create or replace function public.dtf_r2_cancelled_keys()
returns setof text language sql stable security definer set search_path to ''
as $function$
 select * from (select i.storage_path from public.dtf_order_images i join public.dtf_orders o on o.id=i.order_id
 where auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer')
   and i.storage='r2' and i.r2_deleted_at is null and i.storage_path is not null
   and o.status::text in ('cancelled','rejected') and public.dtf_can_see_order(i.order_id)
 union all
 select f.key from public.dtf_object_files f where public.dtf_is_staff_admin() and f.r2_deleted_at is null and public.dtf_object_file_useless(f.key)
 union all
 select d.key from nexus_order_delete_private.files d where public.dtf_is_staff_admin()) z limit 200$function$;

create or replace function public.dtf_r2_can_delete(p_key text)
returns boolean language sql stable security definer set search_path to ''
as $function$
 select coalesce(auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and (
  exists(
   select 1 from public.dtf_order_images i join nexus_relay_private.verified_files v on v.image_id=i.id and v.pc_path=i.pc_path and v.pc_host=i.pc_host and v.size_bytes=i.file_size
   where i.storage_path=p_key and i.storage='r2' and i.relay_state='done' and i.pc_deleted_at is null and public.dtf_can_see_order(i.order_id)
   and not exists(select 1 from public.dtf_orders o where o.id=i.order_id and o.order_source='counter' and o.needs_design and o.status in ('new','in_design')))
  or exists(
   select 1 from public.dtf_order_images i join public.dtf_orders o on o.id=i.order_id
   where i.storage_path=p_key and i.storage='r2' and i.r2_deleted_at is null
   and o.status::text in ('cancelled','rejected') and public.dtf_can_see_order(i.order_id))
  or (public.dtf_is_staff_admin() and public.dtf_object_file_useless(p_key))
  or (public.dtf_is_staff_admin() and exists(select 1 from nexus_order_delete_private.files d where d.key=p_key) and not exists(select 1 from public.dtf_order_images i where i.storage_path=p_key))
  or exists(select 1 from public.dtf_object_files f where f.key=p_key and f.saved_at is not null and f.saved_by=auth.uid() and f.r2_deleted_at is null)
 ),false)$function$;

create or replace function public.dtf_r2_mark_deleted(p_key text)
returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
 if dtf_r2_can_delete(p_key) then
  update dtf_order_images set r2_deleted_at=now() where storage_path=p_key and r2_deleted_at is null;
  update dtf_object_files set r2_deleted_at=now() where key=p_key and r2_deleted_at is null;
  delete from nexus_order_delete_private.files where key=p_key;
 end if;
end$function$;

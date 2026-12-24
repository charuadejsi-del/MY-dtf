-- 210 : un seul bon pour plusieurs commandes du même client retirées à l'atelier (comptoir ou boîte).
-- Le bon porte le code de retrait d'une des commandes du sac ; le serveur retrouve les autres.
-- Ajouts seulement : deux tables, des fonctions nouvelles, et la boîte (lookup / claim) qui sait lire un sac.

create table if not exists public.dtf_pickup_bags (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.dtf_profiles(id),
  lead_order uuid not null references public.dtf_orders(id) on delete cascade,
  destination text not null check (destination in ('counter', 'box')),
  printed_count integer not null default 0,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.dtf_pickup_bag_orders (
  order_id uuid primary key references public.dtf_orders(id) on delete cascade,
  bag_id uuid not null references public.dtf_pickup_bags(id) on delete cascade
);
create index if not exists dtf_pickup_bag_orders_bag on public.dtf_pickup_bag_orders(bag_id);
alter table public.dtf_pickup_bags enable row level security;
alter table public.dtf_pickup_bag_orders enable row level security;
revoke all on public.dtf_pickup_bags, public.dtf_pickup_bag_orders from anon, authenticated;

-- Commandes du même sac encore à retirer (au moins deux), sinon la commande seule.
create or replace function public.dtf_pickup_bag_ready(p_order uuid) returns uuid[]
language sql stable security definer set search_path to 'public' as $$
  select case when count(*) > 1 and bool_or(o.id = p_order) then array_agg(o.id order by o.code) else array[p_order] end
  from dtf_pickup_bag_orders me join dtf_pickup_bag_orders m on m.bag_id = me.bag_id join dtf_orders o on o.id = m.order_id
  join dtf_orders mine on mine.id = me.order_id
  where me.order_id = p_order and o.client_id = mine.client_id and o.delivery_mode = 'pickup' and o.status = 'ready_pickup'
$$;
revoke all on function public.dtf_pickup_bag_ready(uuid) from public, anon, authenticated;

create or replace function public.dtf_pickup_bag_card(p_bag uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare b dtf_pickup_bags; r text := dtf_my_role()::text; lead dtf_orders; c dtf_profiles;
begin
  if auth.uid() is null or r is null or r not in ('admin', 'manager', 'printer', 'counter') then raise exception 'غير مسموح'; end if;
  select * into b from dtf_pickup_bags where id = p_bag;
  if b.id is null then raise exception 'الوصل الموحد غير موجود'; end if;
  if r = 'printer' and not exists (select 1 from dtf_pickup_bag_orders m where m.bag_id = b.id and dtf_printer_slip_access(m.order_id)) then raise exception 'غير مسموح'; end if;
  select o.* into lead from dtf_pickup_bag_orders m join dtf_orders o on o.id = m.order_id
   where m.bag_id = b.id and o.pickup_code is not null order by (o.status = 'ready_pickup') desc, o.code limit 1;
  select * into c from dtf_profiles where id = b.client_id;
  return jsonb_build_object('bag_id', b.id, 'kind', b.destination, 'code', lead.code, 'pickup_code', lead.pickup_code, 'machine_id', lead.machine_id,
    'client_name', c.full_name, 'client_code', c.client_code, 'client_phone', c.phone, 'slip_count', b.printed_count, 'created_at', b.created_at,
    'open', exists (select 1 from dtf_pickup_bag_orders m join dtf_orders o on o.id = m.order_id where m.bag_id = b.id and o.status = 'ready_pickup'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'code', o.code, 'status', o.status, 'billed_meters', o.billed_meters,
        'service', (select name from dtf_services where id = o.service_id),
        'pieces', case when o.order_type = 'products' then (select sum(i.quantity) from dtf_order_items i where i.order_id = o.id) end) order by o.code)
      from dtf_pickup_bag_orders m join dtf_orders o on o.id = m.order_id where m.bag_id = b.id), '[]'::jsonb));
end $$;

create or replace function public.dtf_pickup_bag_create(p_orders uuid[]) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare r text := dtf_my_role()::text; n integer; lead dtf_orders; dest text; b uuid;
begin
  if auth.uid() is null or r is null or r not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  select count(distinct u) into n from unnest(p_orders) u;
  if n is null or n < 2 or n > 30 or n <> coalesce(array_length(p_orders, 1), 0) then raise exception 'اختر طلبيتين على الأقل'; end if;
  perform 1 from dtf_orders where id = any(p_orders) order by id for update;
  if (select count(*) from dtf_orders o where o.id = any(p_orders) and o.delivery_mode = 'pickup' and o.status = 'ready_pickup'
        and o.pickup_code is not null and dtf_printer_slip_access(o.id)) <> n then
    raise exception 'كل الطلبيات يجب أن تكون جاهزة للاستلام من الورشة';
  end if;
  if (select count(distinct o.client_id) from dtf_orders o where o.id = any(p_orders)) <> 1 then raise exception 'الطلبيات ليست لزبون واحد'; end if;
  select * into lead from dtf_orders where id = any(p_orders) order by code limit 1;
  dest := coalesce(lead.pickup_destination, case when lead.order_source = 'counter' then 'counter' else 'box' end);
  -- Un sac, un seul endroit : les autres commandes suivent la première.
  update dtf_orders o set pickup_destination = dest where o.id = any(p_orders)
    and coalesce(o.pickup_destination, case when o.order_source = 'counter' then 'counter' else 'box' end) <> dest;
  delete from dtf_pickup_bag_orders where order_id = any(p_orders);
  delete from dtf_pickup_bags g where (select count(*) from dtf_pickup_bag_orders m where m.bag_id = g.id) < 2;
  insert into dtf_pickup_bags (client_id, lead_order, destination) values (lead.client_id, lead.id, dest) returning id into b;
  insert into dtf_pickup_bag_orders (order_id, bag_id) select u, b from unnest(p_orders) u;
  return dtf_pickup_bag_card(b);
end $$;

-- Journal d'impression : une ligne par commande du sac, et le bon automatique de chacune n'a plus à sortir.
create or replace function public.dtf_pickup_bag_log(p_bag uuid, p_request uuid, p_result text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare b dtf_pickup_bags; r text := dtf_my_role()::text; e dtf_printer_slip_events;
begin
  if auth.uid() is null or r is null or r not in ('admin', 'manager', 'printer') or p_request is null or p_result not in ('submitted', 'confirmed') then raise exception 'طلب غير صحيح'; end if;
  perform dtf_require_shift();
  select * into b from dtf_pickup_bags where id = p_bag for update;
  if b.id is null then raise exception 'الوصل الموحد غير موجود'; end if;
  if r = 'printer' and not exists (select 1 from dtf_pickup_bag_orders m where m.bag_id = b.id and dtf_printer_slip_access(m.order_id)) then raise exception 'غير مسموح'; end if;
  select * into e from dtf_printer_slip_events where request_id = p_request;
  if found then if e.actor_id <> auth.uid() then raise exception 'رقم العملية مستخدم'; end if; return; end if;
  insert into dtf_printer_slip_events (request_id, order_id, actor_id, kind, result)
    select case when m.order_id = b.lead_order then p_request else gen_random_uuid() end, m.order_id, auth.uid(), b.destination, p_result
    from dtf_pickup_bag_orders m where m.bag_id = b.id;
  update dtf_pickup_bags set printed_count = printed_count + 1 where id = b.id;
  update dtf_orders o set slip_printed_at = now(), slip_due_at = coalesce(o.slip_due_at, now())
    where o.id in (select order_id from dtf_pickup_bag_orders where bag_id = b.id) and o.slip_printed_at is null;
end $$;

create or replace function public.dtf_pickup_bag_undo(p_bag uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare r text := dtf_my_role()::text;
begin
  if auth.uid() is null or r is null or r not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  if r = 'printer' and not exists (select 1 from dtf_pickup_bag_orders m where m.bag_id = p_bag and dtf_printer_slip_access(m.order_id)) then raise exception 'غير مسموح'; end if;
  delete from dtf_pickup_bags where id = p_bag;
end $$;

-- Écran de l'imprimeur : les sacs ouverts et les commandes prêtes à retirer.
create or replace function public.dtf_pickup_bags_board() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare r text := dtf_my_role()::text;
begin
  if auth.uid() is null or r is null or r not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'bags', coalesce((select jsonb_agg(dtf_pickup_bag_card(g.id) order by g.created_at desc) from dtf_pickup_bags g
      where (select count(*) from dtf_pickup_bag_orders m where m.bag_id = g.id) > 1
        and exists (select 1 from dtf_pickup_bag_orders m join dtf_orders o on o.id = m.order_id where m.bag_id = g.id and o.status = 'ready_pickup'
                    and (r <> 'printer' or dtf_printer_slip_access(o.id)))), '[]'::jsonb),
    'ready', coalesce((select jsonb_agg(jsonb_build_object('order_id', x.id, 'code', x.code, 'client_id', x.client_id, 'client_name', p.full_name, 'client_code', p.client_code,
        'billed_meters', x.billed_meters, 'service', (select name from dtf_services where id = x.service_id),
        'kind', coalesce(x.pickup_destination, case when x.order_source = 'counter' then 'counter' else 'box' end),
        'bag_id', (select m.bag_id from dtf_pickup_bag_orders m where m.order_id = x.id)) order by x.code)
      from (select o.* from dtf_orders o where o.delivery_mode = 'pickup' and o.status = 'ready_pickup' and o.pickup_code is not null
              and dtf_printer_slip_access(o.id) order by o.updated_at desc limit 300) x join dtf_profiles p on p.id = x.client_id), '[]'::jsonb));
end $$;

-- Comptoir : les commandes qui sont dans le même sac que celle qu'on vient de scanner.
create or replace function public.dtf_counter_bag(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not coalesce(dtf_is_counter(), false) then raise exception 'غير مسموح'; end if;
  return to_jsonb(dtf_pickup_bag_ready(p_order));
end $$;

-- Boîte de retrait : un scan montre et retire tout le sac. Une commande seule garde exactement la réponse d'avant.
create or replace function public.dtf_box_lookup(p_code text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare o dtf_orders := dtf_box_find(p_code); credit boolean; total numeric; due numeric; ids uuid[];
begin
  select credit_allowed into credit from dtf_profiles where id = o.client_id;
  ids := dtf_pickup_bag_ready(o.id);
  if coalesce(array_length(ids, 1), 0) > 1 then
    return (select jsonb_build_object('order_id', o.id, 'code', min(x.code), 'status', 'ready_pickup', 'delivery_mode', 'pickup',
        'meters', sum(coalesce(x.billed_meters, 0)), 'files', (select count(*) from dtf_order_images i where i.order_id = any(ids)),
        'total', sum(coalesce(x.print_amount, 0) + coalesce(x.delivery_fee, 0)), 'paid', sum(coalesce(x.amount_paid, 0)),
        'due', sum(greatest(coalesce(x.print_amount, 0) + coalesce(x.delivery_fee, 0) - coalesce(x.amount_paid, 0), 0)),
        'credit_allowed', coalesce(credit, false), 'can_claim', true, 'box_state', null, 'box_at', null, 'count', count(*),
        'orders', jsonb_agg(jsonb_build_object('code', x.code, 'due', greatest(coalesce(x.print_amount, 0) + coalesce(x.delivery_fee, 0) - coalesce(x.amount_paid, 0), 0)) order by x.code))
      from dtf_orders x where x.id = any(ids));
  end if;
  total := coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0);
  due := greatest(total - coalesce(o.amount_paid, 0), 0);
  return jsonb_build_object('order_id', o.id, 'code', o.code, 'status', o.status, 'delivery_mode', o.delivery_mode,
    'meters', o.billed_meters, 'files', (select count(*) from dtf_order_images where order_id = o.id),
    'total', total, 'paid', coalesce(o.amount_paid, 0), 'due', due, 'credit_allowed', coalesce(credit, false),
    'can_claim', o.delivery_mode = 'pickup' and o.status = 'ready_pickup', 'box_state', o.box_state, 'box_at', o.box_at);
end $$;

create or replace function public.dtf_box_claim(p_code text, p_credit boolean default false) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare o dtf_orders := dtf_box_find(p_code); x dtf_orders; credit boolean; due numeric; st text; ids uuid[]; sum_due numeric := 0; codes bigint[] := '{}';
begin
  select * into o from dtf_orders where id = o.id for update;
  if o.delivery_mode <> 'pickup' then raise exception 'هذه الطلبية ليست للاستلام من الورشة'; end if;
  if o.status = 'delivered' then raise exception 'استُلمت هذه الطلبية من قبل'; end if;
  if o.status <> 'ready_pickup' then raise exception 'الطلبية ليست جاهزة للاستلام بعد'; end if;
  select credit_allowed into credit from dtf_profiles where id = o.client_id;
  ids := dtf_pickup_bag_ready(o.id);
  for x in select * from dtf_orders where id = any(ids) and client_id = o.client_id and delivery_mode = 'pickup' and status = 'ready_pickup' order by code for update loop
    due := greatest(coalesce(x.print_amount, 0) + coalesce(x.delivery_fee, 0) - coalesce(x.amount_paid, 0), 0);
    if coalesce(p_credit, false) and due > 0 then
      if not coalesce(credit, false) then raise exception 'غير مسموح لك بالدَّين — ضع المبلغ في الصندوق'; end if;
      st := 'credit';
      update dtf_orders set status = 'delivered', box_state = st, box_at = now(), box_declared = 0 where id = x.id;
    else
      st := 'declared';
      update dtf_orders set status = 'delivered', box_state = st, box_at = now(), box_declared = due,
             amount_paid = coalesce(amount_paid, 0) + due where id = x.id;
    end if;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
    values (x.id, auth.uid(), x.status, 'delivered', case when st = 'credit' then 'استلمها الزبون من الصندوق — دَين ' || round(due, 2) || ' دج'
      else 'استلمها الزبون من الصندوق — صرّح بدفع ' || round(due, 2) || ' دج (بانتظار التأكيد)' end);
    insert into dtf_notifications (user_id, order_id, title, body)
    select p.id, x.id, 'استلام من الصندوق — طلبية #' || x.code,
           case when st = 'credit' then 'دَين ' || round(due, 2) || ' دج' else 'صرّح بدفع ' || round(due, 2) || ' دج — أكّد عند عدّ الصندوق' end
    from dtf_profiles p where p.role in ('admin', 'manager') and coalesce(p.active, true);
    sum_due := sum_due + due; codes := codes || x.code::bigint;
  end loop;
  if coalesce(array_length(codes, 1), 0) > 1 then
    return jsonb_build_object('ok', true, 'state', case when coalesce(p_credit, false) and sum_due > 0 then 'credit' else 'declared' end, 'amount', sum_due, 'code', codes[1], 'codes', to_jsonb(codes), 'count', array_length(codes, 1));
  end if;
  return jsonb_build_object('ok', true, 'state', st, 'amount', sum_due, 'code', o.code);
end $$;

do $$ declare f text; begin
  foreach f in array array['dtf_pickup_bag_card(uuid)', 'dtf_pickup_bag_create(uuid[])', 'dtf_pickup_bag_log(uuid, uuid, text)', 'dtf_pickup_bag_undo(uuid)', 'dtf_pickup_bags_board()', 'dtf_counter_bag(uuid)', 'dtf_box_lookup(text)', 'dtf_box_claim(text, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

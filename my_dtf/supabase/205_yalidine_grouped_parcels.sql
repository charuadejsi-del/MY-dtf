-- 205 — Yalidine : un seul colis pour plusieurs commandes du même client à la même adresse, « سماح بالدين »
-- (rien à encaisser, le client paie seulement la livraison), et séparation « chez Yalidine » / vraie dette.
-- Additif : 3 colonnes + fonctions. Aucune commande existante n'est modifiée.

alter table public.dtf_orders add column if not exists ship_group uuid;              -- commande principale du colis commun (null = colis seul)
alter table public.dtf_orders add column if not exists ship_credit boolean not null default false; -- envoyé à crédit
alter table public.dtf_orders add column if not exists ship_credit_by uuid;
create index if not exists dtf_orders_tracking_idx on public.dtf_orders(tracking_number) where tracking_number is not null;

-- Argent encaissé par Yalidine et pas encore versé à l'atelier : ce n'est pas une dette du client.
create or replace function public.dtf_order_at_carrier(o public.dtf_orders) returns numeric language sql stable set search_path = '' as $$
  select case when o.status = 'delivered' and o.carrier = 'Yalidine' and o.tracking_number is not null
                   and o.ship_paid_at is null and not o.ship_credit
              then least(greatest(coalesce(o.ship_cod, 0), 0), public.dtf_order_due(o)) else 0 end
$$;
create or replace function public.dtf_order_debt(o public.dtf_orders) returns numeric language sql stable set search_path = '' as $$
  select public.dtf_order_due(o) - public.dtf_order_at_carrier(o)
$$;
revoke all on function public.dtf_order_at_carrier(public.dtf_orders), public.dtf_order_debt(public.dtf_orders) from public, anon;
grant execute on function public.dtf_order_at_carrier(public.dtf_orders), public.dtf_order_debt(public.dtf_orders) to authenticated, service_role;

-- Même client + même téléphone + même destination = même colis possible.
create or replace function public.dtf_ship_dest_key(o public.dtf_orders) returns text language sql immutable set search_path = '' as $$
  select concat_ws('|', o.client_id::text, right(regexp_replace(coalesce(o.ship_phone, ''), '\D', '', 'g'), 9), o.delivery_mode::text,
    coalesce(o.ship_wilaya_code::text, lower(btrim(coalesce(o.ship_wilaya, '')))),
    case when o.delivery_mode::text = 'stopdesk' and o.ship_center_id is not null then o.ship_center_id::text
         else lower(btrim(coalesce(o.ship_commune, ''))) || '|' || lower(regexp_replace(btrim(coalesce(o.ship_address, '')), '\s+', ' ', 'g')) end)
$$;
-- Pourquoi une commande ne peut pas partir maintenant (null = prête).
create or replace function public.dtf_ship_blocker(o public.dtf_orders) returns text language sql stable set search_path = '' as $$
  select case
    when o.delivery_mode::text = 'pickup' then 'استلام من الورشة'
    when o.tracking_number is not null or o.courier_id is not null or lower(coalesce(o.carrier, '')) = 'livreur' then 'مرتبطة بالتوصيل بالفعل'
    when o.ship_creation_token is not null then 'إنشاء سابق قيد التحقق'
    when o.status::text not in ('printed', 'ready_pickup') then 'لم تكتمل الطباعة'
    when coalesce(o.press_qty_done, 0) < coalesce(o.press_qty_total, 0) or (o.order_type = 'products' and o.press_released_at is null) then 'الضغط لم يكتمل'
    when o.opt_cut and o.cut_done_at is null then 'القصّ لم ينتهِ'
  end
$$;
revoke all on function public.dtf_ship_dest_key(public.dtf_orders), public.dtf_ship_blocker(public.dtf_orders) from public, anon, authenticated;

-- Les autres commandes du même client pour la même adresse, à proposer dans la fenêtre d'envoi.
create or replace function public.dtf_ship_siblings(p_order uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.dtf_orders; c public.dtf_profiles;
begin
  if auth.uid() is null or not coalesce(public.dtf_is_staff_admin() or public.dtf_printer_slip_access(p_order), false) then raise exception 'غير مسموح'; end if;
  select * into o from public.dtf_orders where id = p_order;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  select * into c from public.dtf_profiles where id = o.client_id;
  return jsonb_build_object('lead', o.id, 'client_name', c.full_name, 'credit_allowed', coalesce(c.credit_allowed, false), 'fee', o.ship_fee,
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'status', x.status, 'created_at', x.created_at,
        'service', (select name from public.dtf_services where id = x.service_id),
        'amount', greatest(0, round(coalesce(x.print_amount, 0) - coalesce(x.amount_paid, 0))),
        'blocker', public.dtf_ship_blocker(x)) order by (x.id = o.id) desc, x.code)
      from public.dtf_orders x
      where x.client_id = o.client_id
        and (x.id = o.id or (public.dtf_ship_dest_key(x) = public.dtf_ship_dest_key(o) and x.delivery_mode::text <> 'pickup'
             and x.status::text in ('new', 'in_design', 'ready_to_print', 'printing', 'printed', 'ready_pickup')
             and x.tracking_number is null and x.courier_id is null and lower(coalesce(x.carrier, '')) <> 'livreur'
             and not exists (select 1 from nexus_group_private.single_order_requests r where r.order_id = x.id and r.submitted_at is null)))), '[]'::jsonb));
end $$;
revoke all on function public.dtf_ship_siblings(uuid) from public, anon;
grant execute on function public.dtf_ship_siblings(uuid) to authenticated;

-- Réserve toutes les commandes du colis (serveur seulement). La 1re = commande principale.
create or replace function public.dtf_ship_parcel_claim(p_orders uuid[], p_actor uuid, p_token uuid, p_credit boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r text; lead public.dtf_orders; o public.dtf_orders; n integer := coalesce(cardinality(p_orders), 0); why text; res jsonb;
begin
  perform nexus_access_private.require_for(p_actor, 'shipment_create');
  if p_token is null or n not between 1 and 30 or (select count(distinct x) from unnest(p_orders) x) <> n then raise exception 'قائمة طلبيات غير صالحة'; end if;
  select role::text into r from public.dtf_profiles where id = p_actor and active;
  perform 1 from public.dtf_orders where id = any(p_orders) order by id for update;
  select * into lead from public.dtf_orders where id = p_orders[1];
  if lead.id is null or not coalesce(r in ('admin', 'manager') or (r = 'printer' and (lead.printer_id = p_actor or (lead.printer_id is null and exists (
       select 1 from public.dtf_machines m where m.id = lead.machine_id and m.active and m.assigned_operator_id = p_actor)))), false) then raise exception 'غير مسموح'; end if;
  if (select count(*) from public.dtf_orders where id = any(p_orders)) <> n then raise exception 'إحدى الطلبيات غير موجودة'; end if;
  for o in select * from public.dtf_orders where id = any(p_orders) order by code loop
    why := public.dtf_ship_blocker(o);
    if why is not null then raise exception 'MD%: %', o.code, why; end if;
    if public.dtf_ship_dest_key(o) is distinct from public.dtf_ship_dest_key(lead) then raise exception 'MD%: زبون أو عنوان مختلف — لا يمكن جمعها في نفس الطرد', o.code; end if;
  end loop;
  if coalesce(p_credit, false) and not exists (select 1 from public.dtf_profiles where id = lead.client_id and credit_allowed) then raise exception 'هذا الزبون غير مسموح له بالدين'; end if;
  update public.dtf_orders set ship_creation_token = p_token, ship_creation_at = now() where id = any(p_orders);
  insert into public.dtf_order_events(order_id, actor_id, from_status, to_status, note)
    select id, p_actor, status, status, 'طلب إنشاء شحنة' from public.dtf_orders where id = any(p_orders);
  select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'print_amount', coalesce(print_amount, 0),
           'amount', greatest(0, round(coalesce(print_amount, 0) - coalesce(amount_paid, 0)))) order by (id = lead.id) desc, code)
    into res from public.dtf_orders where id = any(p_orders);
  return res;
end $$;

-- Enregistre le colis créé sur toutes ses commandes, en une seule fois.
create or replace function public.dtf_ship_parcel_created(p_token uuid, p_actor uuid, p_lead uuid, p_tracking text, p_label text, p_credit boolean, p_amount numeric, p_ship jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer; codes text;
begin
  if p_token is null or nullif(btrim(p_tracking), '') is null then raise exception 'رقم التتبع غير صالح'; end if;
  perform 1 from public.dtf_orders where ship_creation_token = p_token order by id for update;
  select count(*), string_agg('MD' || code, ' + ' order by code) into n, codes from public.dtf_orders where ship_creation_token = p_token;
  if n = 0 or not exists (select 1 from public.dtf_orders where id = p_lead and ship_creation_token = p_token) then raise exception 'حجز الطرد غير موجود'; end if;
  insert into public.dtf_order_events(order_id, actor_id, from_status, to_status, note)
    select id, p_actor, status, status, concat_ws(' · ', case when n > 1 then 'طرد واحد: ' || codes end,
           case when p_credit then 'سماح بالدين: الزبون يدفع التوصيل فقط' end)
      from public.dtf_orders where ship_creation_token = p_token and (n > 1 or p_credit);
  update public.dtf_orders set
    carrier = 'Yalidine', tracking_number = p_tracking, status = 'shipped', shipped_at = clock_timestamp(), ship_status = 'created', ship_status_raw = 'En préparation',
    ship_cod = case when p_credit then 0 when n = 1 and p_amount is not null then greatest(0, round(p_amount)) else greatest(0, round(coalesce(print_amount, 0) - coalesce(amount_paid, 0))) end,
    ship_credit = coalesce(p_credit, false), ship_credit_by = case when p_credit then p_actor end,
    ship_group = case when n > 1 then p_lead end,
    ship_fee = case when id = p_lead then coalesce((p_ship->>'fee')::numeric, ship_fee) else 0 end,
    ship_wilaya_code = (p_ship->>'wilaya_code')::integer, ship_commune = p_ship->>'commune', ship_name = p_ship->>'name', ship_phone = p_ship->>'phone', ship_address = p_ship->>'address',
    delivery_mode = (p_ship->>'mode')::public.dtf_delivery_mode, ship_center_id = (p_ship->>'center_id')::integer,
    ship_label_url = p_label, delivery_fee = 0, ship_attempts = 0, ship_reason = null
  where ship_creation_token = p_token;
  return n;
end $$;

-- Refus explicite de la société : aucune expédition n'existe, on libère la réservation.
create or replace function public.dtf_ship_parcel_release(p_token uuid, p_note text default null) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.dtf_order_events(order_id, from_status, to_status, note)
    select id, status, status, left('رفضت شركة التوصيل الطرد' || coalesce(': ' || p_note, ''), 300) from public.dtf_orders where ship_creation_token = p_token and tracking_number is null;
  update public.dtf_orders set ship_creation_token = null, ship_creation_at = null where ship_creation_token = p_token and tracking_number is null;
  get diagnostics n = row_count; return n;
end $$;

-- Colis annulé chez la société : toutes ses commandes reviennent à « مطبوعة ».
create or replace function public.dtf_ship_parcel_cancelled(p_tracking text, p_actor uuid default null) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer; fee numeric;
begin
  if nullif(btrim(p_tracking), '') is null then raise exception 'رقم التتبع غير صالح'; end if;
  perform 1 from public.dtf_orders where tracking_number = p_tracking and carrier = 'Yalidine' order by id for update;
  select max(ship_fee) into fee from public.dtf_orders where tracking_number = p_tracking and carrier = 'Yalidine';
  insert into public.dtf_order_events(order_id, actor_id, from_status, to_status, note)
    select id, p_actor, status, status, 'أُلغي الطرد ' || p_tracking || ' عند Yalidine' from public.dtf_orders where tracking_number = p_tracking and carrier = 'Yalidine';
  update public.dtf_orders set tracking_number = null, carrier = null, ship_status = null, ship_status_raw = null, ship_events = null, shipped_at = null, status = 'printed',
    ship_label_url = null, ship_attempts = 0, ship_reason = null,
    ship_fee = fee, ship_cod = null, ship_group = null, ship_credit = false, ship_credit_by = null
  where tracking_number = p_tracking and carrier = 'Yalidine';
  get diagnostics n = row_count; return n;
end $$;
revoke all on function public.dtf_ship_parcel_claim(uuid[], uuid, uuid, boolean), public.dtf_ship_parcel_created(uuid, uuid, uuid, text, text, boolean, numeric, jsonb),
  public.dtf_ship_parcel_release(uuid, text), public.dtf_ship_parcel_cancelled(text, uuid) from public, anon, authenticated;
grant execute on function public.dtf_ship_parcel_claim(uuid[], uuid, uuid, boolean), public.dtf_ship_parcel_created(uuid, uuid, uuid, text, text, boolean, numeric, jsonb),
  public.dtf_ship_parcel_release(uuid, text), public.dtf_ship_parcel_cancelled(text, uuid) to service_role;

-- Réouverture manuelle d'une création incertaine : toutes les commandes de la même tentative.
create or replace function public.dtf_ship_create_reset(p_order uuid) returns void language plpgsql security definer set search_path = 'public' as $$
declare o dtf_orders; t uuid;
begin
 if auth.uid() is null or not coalesce(dtf_is_staff_admin(),false) then raise exception 'غير مسموح';end if;
 select * into o from dtf_orders where id=p_order for update;
 if o.ship_creation_token is null or o.tracking_number is not null or o.ship_creation_at>now()-interval '10 minutes' then raise exception 'لا يمكن إعادة المحاولة الآن';end if;
 t:=o.ship_creation_token;
 insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) select id,auth.uid(),status,status,'أكد المدير عدم وجود الشحنة لدى الناقل وأعاد فتح المحاولة' from dtf_orders where ship_creation_token=t and tracking_number is null;
 update dtf_orders set ship_creation_token=null,ship_creation_at=null where ship_creation_token=t and tracking_number is null;
end $$;

-- Versement confirmé par Yalidine : la commande devient payée ; la caisse compte en centimes ; jamais deux fois le même argent.
create or replace function public.dtf_yalidine_mark_paid(p_order_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.dtf_orders; sysid uuid:='00000000-0000-0000-0000-00000000da7a'::uuid; v numeric;
begin
  select * into o from public.dtf_orders where id=p_order_id for update;
  if not found or o.carrier<>'Yalidine' then raise exception 'طلب غير صالح'; end if;
  if o.ship_paid_at is not null then return jsonb_build_object('already',true); end if;
  v := case when o.ship_credit then 0 else least(greatest(coalesce(o.ship_cod,0),0), public.dtf_order_due(o)) end;
  update public.dtf_orders set ship_paid_at=clock_timestamp(), amount_paid=coalesce(amount_paid,0)+v where id=p_order_id;
  if v>0 then
    insert into public.dtf_order_events(order_id,from_status,to_status,note) values(o.id,o.status,o.status,'دفعت Yalidine '||v||' دج — الطرد '||coalesce(o.tracking_number,''));
    if exists(select 1 from nexus_treasury_private.config) then
      begin
        perform nexus_treasury_private.post_system(gen_random_uuid(), sysid, 'courier', null, 'reception',
          round(v*100)::bigint, 'ياليدين — تحصيل طرد #'||o.code, null, 'yalidine-paid:'||o.id);
      exception when others then
        insert into public.dtf_notifications(user_id,order_id,title,body)
        select p.id, o.id, 'فشل ترحيل مبلغ ياليدين تلقائياً — طلبية #'||o.code, sqlerrm
        from public.dtf_profiles p where p.role in ('admin','manager') and p.active;
      end;
    end if;
  end if;
  return jsonb_build_object('ok',true,'amount',v);
end $$;

-- Fiches existantes : remplacements ciblés, vérifiés un par un.
do $mig$
declare
  procedure_def text;
  function_oid regprocedure;
begin
  -- Liste des clients
  function_oid := 'public.dtf_clients_board(text)'::regprocedure; procedure_def := pg_get_functiondef(function_oid);
  if position('dtf_order_debt' in procedure_def) = 0 then
    if (length(procedure_def)-length(replace(procedure_def,'dtf_order_due(o)','')))/length('dtf_order_due(o)') <> 2 then raise exception 'clients_board inattendu'; end if;
    procedure_def := replace(procedure_def,'dtf_order_due(o)','dtf_order_debt(o)');
    procedure_def := replace(procedure_def, $a$'last_at', (select$a$, $a$'at_carrier', coalesce((select sum(dtf_order_at_carrier(o)) from dtf_orders o where o.client_id = p.id and o.status = 'delivered'), 0),
               'last_at', (select$a$);
    procedure_def := replace(procedure_def, $a$'debt_total', coalesce($a$, $a$'carrier_total', coalesce((select sum(dtf_order_at_carrier(o)) from dtf_orders o where o.status = 'delivered'), 0),
    'debt_total', coalesce($a$);
    if position('at_carrier''' in procedure_def)=0 or position('carrier_total' in procedure_def)=0 then raise exception 'clients_board non modifié'; end if;
    execute procedure_def;
  end if;
  -- Fiche client
  function_oid := 'public.dtf_client_detail(uuid)'::regprocedure; procedure_def := pg_get_functiondef(function_oid);
  if position('dtf_order_debt' in procedure_def) = 0 then
    if (length(procedure_def)-length(replace(procedure_def,'dtf_order_due(o)','')))/length('dtf_order_due(o)') <> 2 then raise exception 'client_detail inattendu'; end if;
    procedure_def := replace(procedure_def, $a$'due', dtf_order_due(o)$a$, $a$'due', dtf_order_debt(o), 'at_carrier', dtf_order_at_carrier(o), 'ship_credit', o.ship_credit$a$);
    procedure_def := replace(procedure_def,'dtf_order_due(o)','dtf_order_debt(o)');
    procedure_def := replace(procedure_def, $a$'orders', coalesce((select jsonb_agg$a$, $a$'at_carrier', coalesce((select sum(dtf_order_at_carrier(o)) from dtf_orders o where o.client_id = p.id and o.status = 'delivered'), 0),
      'orders', coalesce((select jsonb_agg$a$);
    if position('''at_carrier'', coalesce' in procedure_def)=0 or position('ship_credit' in procedure_def)=0 then raise exception 'client_detail non modifié'; end if;
    execute procedure_def;
  end if;
  -- Règlement de dette : ne touche pas l'argent encore chez Yalidine
  function_oid := 'public.dtf_client_pay_debt(uuid,numeric,text,text)'::regprocedure; procedure_def := pg_get_functiondef(function_oid);
  if position('dtf_order_debt' in procedure_def) = 0 then
    if (length(procedure_def)-length(replace(procedure_def,'dtf_order_due(','')))/length('dtf_order_due(') <> 3 then raise exception 'client_pay_debt inattendu'; end if;
    execute replace(procedure_def,'dtf_order_due(','dtf_order_debt(');
  end if;
  -- Bon du poste d'impression : commandes du même colis
  function_oid := 'public.dtf_printer_slip_card(uuid)'::regprocedure; procedure_def := pg_get_functiondef(function_oid);
  if position('parcel_codes' in procedure_def) = 0 then
    if (length(procedure_def)-length(replace(procedure_def, $a$jsonb_build_object('kind',k,$a$,'')))/length($a$jsonb_build_object('kind',k,$a$) <> 1 then raise exception 'slip_card inattendu'; end if;
    execute replace(procedure_def, $a$jsonb_build_object('kind',k,$a$, $a$jsonb_build_object('kind',k,'parcel_lead',o.ship_group,'ship_credit',o.ship_credit,'parcel_codes',case when o.ship_group is not null then (select jsonb_agg(x.code order by x.code) from dtf_orders x where x.tracking_number=o.tracking_number) end,$a$);
  end if;
  -- Journal d'impression : un bordereau commun compte pour toutes ses commandes
  function_oid := 'public.dtf_printer_slip_log(uuid,uuid,text,text)'::regprocedure; procedure_def := pg_get_functiondef(function_oid);
  if position('ship_group' in procedure_def) = 0 then
    if (length(procedure_def)-length(replace(procedure_def, 'values(p_request,p_order,auth.uid(),p_kind,p_result);','')))/length('values(p_request,p_order,auth.uid(),p_kind,p_result);') <> 1 then raise exception 'slip_log inattendu'; end if;
    execute replace(procedure_def, 'values(p_request,p_order,auth.uid(),p_kind,p_result);', $a$values(p_request,p_order,auth.uid(),p_kind,p_result);
 if p_kind='carrier' then insert into dtf_printer_slip_events(request_id,order_id,actor_id,kind,result) select gen_random_uuid(),x.id,auth.uid(),p_kind,p_result from dtf_orders x join dtf_orders l on l.id=p_order where l.ship_group is not null and x.tracking_number=l.tracking_number and x.id<>p_order; end if;$a$);
  end if;
end $mig$;

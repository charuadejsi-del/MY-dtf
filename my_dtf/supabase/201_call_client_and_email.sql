-- زر الاتصال المباشر بالزبون (جديدة/تصميم/طباعة) + البريد الإلكتروني في فيش الزبون.

drop function public.dtf_work_orders();
create function public.dtf_work_orders()
 returns table(id uuid, code bigint, status dtf_order_status, billed_meters numeric, estimated_length_cm numeric, final_length_cm numeric, client_note text, delivery_mode dtf_delivery_mode, designer_id uuid, printer_id uuid, machine_id uuid, print_started_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, client_name text, order_kind text, return_reason text, client_phone text)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
#variable_conflict use_column
declare r dtf_role := dtf_my_role();
begin
  if r is null or r = 'client' then raise exception 'Réservé au personnel'; end if;
  return query
  select o.id, o.code, o.status, o.billed_meters, o.estimated_length_cm, o.final_length_cm, o.client_note,
         o.delivery_mode, o.designer_id, o.printer_id, o.machine_id, o.print_started_at, o.created_at, o.updated_at,
         split_part(p.full_name, ' ', 1), o.order_kind, o.return_reason, coalesce(o.ship_phone, p.phone)
  from dtf_orders o join dtf_profiles p on p.id = o.client_id
  where not nexus_group_private.is_draft(o.id) and ((r = 'designer' and ((o.designer_id = auth.uid() and (o.status in ('in_design', 'ready_to_print', 'printing') or o.updated_at > now() - interval '1 day'))
                             or (o.status = 'new' and o.designer_id is null and (o.order_kind = 'design' or o.return_reason is not null))))
     or (r = 'printer' and ((o.status = 'new' and o.designer_id is null and (o.order_kind = 'design' or o.return_reason is not null) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and dtf_machine_supports(m.id, o.service_id) and (o.machine_id is null or o.machine_id=m.id))) or (o.designer_id = auth.uid() and o.status = 'in_design') or (o.status = 'ready_to_print' and (o.printer_id is null or o.printer_id=auth.uid()) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and dtf_machine_supports(m.id, o.service_id) and (o.machine_id is null or o.machine_id=m.id)))
                            or (o.printer_id = auth.uid() and (o.status <> 'printing' and o.updated_at > now() - interval '1 day' or (o.status='printing' and dtf_industrial_machine_access(o.machine_id))))))
     or (r in ('admin', 'manager') and o.status in ('new', 'in_design', 'ready_to_print', 'printing')))
  order by o.industrial_priority desc, o.updated_at;
end $function$;

create or replace function public.dtf_client_detail(p_client uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if auth.uid() is null or (dtf_is_staff_admin() or dtf_my_role() = 'counter') is not true then raise exception 'غير مسموح'; end if;
  return (select jsonb_build_object('id', p.id, 'name', p.full_name, 'client_code', p.client_code, 'phone', p.phone, 'wilaya', p.wilaya, 'commune', p.commune, 'address', p.address,
      'email', (select u.email from auth.users u where u.id = p.auth_user_id),
      'special_price', p.special_price, 'credit_allowed', p.credit_allowed, 'created_at', p.created_at,
      'debt', coalesce((select sum(dtf_order_due(o)) from dtf_orders o where o.client_id = p.id and (o.status = 'delivered' or (o.status = 'cancelled' and coalesce(o.cancel_fee,0) > 0))), 0),
      'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'status', o.status, 'delivery_mode', o.delivery_mode,
                 'meters', o.billed_meters, 'total', coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0), 'paid', coalesce(o.amount_paid,0),
                 'due', dtf_order_due(o), 'created_at', o.created_at) order by o.created_at desc) from dtf_orders o where o.client_id = p.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', y.amount, 'method', y.method, 'note', y.note, 'code', o.code, 'at', y.created_at,
                 'by', (select full_name from dtf_profiles where id = y.received_by)) order by y.created_at desc)
                 from dtf_payments y join dtf_orders o on o.id = y.order_id where o.client_id = p.id), '[]'::jsonb))
    from dtf_profiles p where p.id = p_client and p.role = 'client');
end $function$;

-- 216: la station d'impression affiche le nom complet du client (déjà appliquée sur le projet).
-- Additive : CREATE OR REPLACE de deux fonctions, seule l'expression du nom change
-- (split_part(full_name,' ',1) -> full_name).
CREATE OR REPLACE FUNCTION public.dtf_work_orders()
 RETURNS TABLE(id uuid, code bigint, status dtf_order_status, billed_meters numeric, estimated_length_cm numeric, final_length_cm numeric, client_note text, delivery_mode dtf_delivery_mode, designer_id uuid, printer_id uuid, machine_id uuid, print_started_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, client_name text, order_kind text, return_reason text, client_phone text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare r dtf_role := dtf_my_role();
begin
  if r is null or r = 'client' then raise exception 'Réservé au personnel'; end if;
  return query
  select o.id, o.code, o.status, o.billed_meters, o.estimated_length_cm, o.final_length_cm, o.client_note,
         o.delivery_mode, o.designer_id, o.printer_id, o.machine_id, o.print_started_at, o.created_at, o.updated_at,
         p.full_name, o.order_kind, o.return_reason, coalesce(o.ship_phone, p.phone)
  from dtf_orders o join dtf_profiles p on p.id = o.client_id
  where not nexus_group_private.is_draft(o.id) and ((r = 'designer' and ((o.designer_id = auth.uid() and (o.status in ('in_design', 'ready_to_print', 'printing') or o.updated_at > now() - interval '1 day'))
                             or (o.status = 'new' and o.designer_id is null and (o.order_kind = 'design' or o.return_reason is not null))))
     or (r = 'printer' and ((o.status = 'new' and o.designer_id is null and (o.order_kind = 'design' or o.return_reason is not null) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and dtf_machine_supports(m.id, o.service_id) and (o.machine_id is null or o.machine_id=m.id))) or (o.designer_id = auth.uid() and o.status = 'in_design') or (o.status = 'ready_to_print' and (o.printer_id is null or o.printer_id=auth.uid()) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and dtf_machine_supports(m.id, o.service_id) and (o.machine_id is null or o.machine_id=m.id)))
                            or (o.printer_id = auth.uid() and (o.status <> 'printing' and o.updated_at > now() - interval '1 day' or (o.status='printing' and dtf_industrial_machine_access(o.machine_id))))))
     or (r in ('admin', 'manager') and o.status in ('new', 'in_design', 'ready_to_print', 'printing')))
  order by o.industrial_priority desc, o.updated_at;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_confirmation_info(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager','printer','designer'),false) or not dtf_can_see_order(p_order) then raise exception 'غير مسموح';end if;
 return (select jsonb_build_object('needs_confirmation',o.needs_confirmation,'confirmed_by',o.confirmed_by,'confirmed_at',o.confirmed_at,'confirm_note',o.confirm_note,
 'confirmed_name',(select full_name from dtf_profiles where id=o.confirmed_by),'trusted',p.trusted,'service_id',o.service_id,
 'can_confirm',dtf_confirmation_allowed(o.id),'confirmation_has_files',exists(select 1 from dtf_order_images i where i.order_id=o.id),'client_phone',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then p.phone end,
 'client_name',p.full_name,
 'client_code',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then p.client_code end,
 'confirmation_total',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0) end)
 from dtf_orders o join dtf_profiles p on p.id=o.client_id where o.id=p_order);
end $function$;

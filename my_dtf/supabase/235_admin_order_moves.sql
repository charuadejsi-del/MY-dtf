-- 235 : déplacements que l'assistant du gérant ne savait pas faire. Administrateur seulement ; p_apply = false ne fait que vérifier.

-- « Le fichier du client est prêt » : la commande va à l'impression sans designer, avec le fichier du client tel quel.
create or replace function public.dtf_admin_file_ready(p_order uuid, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare o public.dtf_orders; why text; len numeric;
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'هذه العملية للمدير فقط' using errcode='42501'; end if;
  if p_apply then select * into o from public.dtf_orders where id = p_order for update; else select * into o from public.dtf_orders where id = p_order; end if;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  len := coalesce(o.final_length_cm, o.estimated_length_cm);
  why := case
    when nexus_group_private.is_draft(o.id) then 'الزبون لم يؤكد جميع ملفات الطلبية بعد'
    when o.order_type <> 'print' then 'طلبية السلع تُجهَّز من صفحتها'
    when o.needs_confirmation then 'هذه الطلبية تحتاج تأكيداً أولاً'
    when o.status::text not in ('new', 'in_design') then 'الطلبية ليست قبل الطباعة'
    when not exists (select 1 from public.dtf_order_images i where i.order_id = o.id) then 'لم يرفع الزبون ملف الطلبية بعد'
    when o.return_reason is not null then 'أرجع الطابع هذا الملف: ' || o.return_reason
    when exists (select 1 from nexus_design_private.files f where f.order_id = o.id and f.state <> 'abandoned') then 'بدأ المصمم رفع ملف لهذه الطلبية. أكمله من صفحتها'
    when not coalesce(len > 0, false) then 'طول الملف غير معروف. افتح الطلبية وحدّده'
  end;
  if p_apply then
    if why is not null then raise exception '%', why; end if;
    if o.status::text = 'in_design' then update public.dtf_orders set status = 'new', designer_id = null where id = o.id; end if;
    update public.dtf_orders set order_kind = 'ready', needs_design = false, designer_id = null, final_length_cm = len, status = 'ready_to_print' where id = o.id;
    insert into public.dtf_order_events(order_id, actor_id, from_status, to_status, note)
    values (o.id, auth.uid(), 'ready_to_print', 'ready_to_print', 'ملف الزبون جاهز، بلا تصميم. نقلها المدير إلى الطباعة');
  end if;
  return jsonb_build_object('why', why, 'length_cm', len, 'amount', o.print_amount, 'with_designer', o.designer_id is not null, 'applied', p_apply);
end $$;

-- Remise au client annulée : la commande redevient « prête à retirer ». Le paiement ne change pas.
create or replace function public.dtf_admin_undo_delivery(p_order uuid, p_reason text, p_apply boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare o public.dtf_orders; why text; r text := trim(coalesce(p_reason, ''));
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'هذه العملية للمدير فقط' using errcode='42501'; end if;
  if p_apply then select * into o from public.dtf_orders where id = p_order for update; else select * into o from public.dtf_orders where id = p_order; end if;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  why := case
    when o.status::text <> 'delivered' then 'الطلبية ليست مُسلَّمة'
    when o.delivery_mode <> 'pickup' or o.tracking_number is not null or o.courier_id is not null or o.box_state is not null then 'سُلّمت عن طريق التوصيل. تُصحَّح من صفحة التوصيل'
    when exists (select 1 from public.dtf_invoice_orders z join public.dtf_invoices v on v.id = z.invoice_id where z.order_id = o.id and v.status = 'locked') then 'الطلبية في فاتورة مقفلة'
  end;
  if p_apply then
    if why is not null then raise exception '%', why; end if;
    if length(r) not between 2 and 300 then raise exception 'اكتب سبب التراجع'; end if;
    update public.dtf_orders set status = 'ready_pickup' where id = o.id;
    insert into public.dtf_order_events(order_id, actor_id, from_status, to_status, note)
    values (o.id, auth.uid(), 'ready_pickup', 'ready_pickup', 'أُلغي التسليم: ' || r);
  end if;
  return jsonb_build_object('why', why, 'paid', o.amount_paid, 'applied', p_apply);
end $$;

revoke all on function public.dtf_admin_file_ready(uuid, boolean), public.dtf_admin_undo_delivery(uuid, text, boolean) from public, anon;
grant execute on function public.dtf_admin_file_ready(uuid, boolean), public.dtf_admin_undo_delivery(uuid, text, boolean) to authenticated;

create or replace function public.dtf_staff_quote_link(p_id uuid,p_code bigint) returns void language plpgsql security definer set search_path=public as $$
declare q dtf_client_quotes;o dtf_orders;
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'غير مسموح';end if;
 select * into q from dtf_client_quotes where id=p_id for update;
 if q.id is null or q.state<>'accepted' then raise exception 'العرض غير مقبول';end if;
 select * into o from dtf_orders where code=p_code and client_id=q.client_id and service_id=q.service_id and order_type='products' and status not in ('cancelled','rejected') for update;
 if o.id is null or coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0)<>q.amount then raise exception 'الطلبية أو المبلغ لا يطابق العرض';end if;
 if exists(
  (select (x->>'variant_id')::uuid as variant_id,x->>'origin' as origin,sum((x->>'quantity')::integer)::bigint as qty from jsonb_array_elements(q.items)x group by 1,2
   except select i.variant_id,i.origin,sum(i.quantity)::bigint from dtf_order_items i where i.order_id=o.id group by 1,2)
  union all
  (select i.variant_id,i.origin,sum(i.quantity)::bigint from dtf_order_items i where i.order_id=o.id group by 1,2
   except select (x->>'variant_id')::uuid,x->>'origin',sum((x->>'quantity')::integer)::bigint from jsonb_array_elements(q.items)x group by 1,2)
 ) then raise exception 'المنتجات والكميات لا تطابق العرض المقبول';end if;
 update dtf_client_quotes set state='converted',order_id=o.id,updated_at=now() where id=q.id;
 insert into dtf_notifications(user_id,order_id,title,body) values(q.client_id,o.id,'تم إنشاء طلبيتك','يمكنك متابعة طلب المنتجات الآن');
end $$;
revoke all on function public.dtf_staff_quote_link(uuid,bigint) from public,anon,authenticated;
grant execute on function public.dtf_staff_quote_link(uuid,bigint) to authenticated;
notify pgrst,'reload schema';

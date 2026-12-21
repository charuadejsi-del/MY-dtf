-- Only disclose a customer's own order, actual linked fresh job, and public-facing payment/item fields.
create function public.dtf_client_order_insights(p_order uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare o dtf_orders; live jsonb; n integer;
begin
 if auth.uid() is null or dtf_my_role() is distinct from 'client' then raise exception 'غير مسموح';end if;
 select * into o from dtf_orders where id=p_order and client_id=auth.uid();
 if o.id is null then raise exception 'الطلبية غير متاحة';end if;
 if o.status='printing' and o.machine_id is not null then
  select count(*), (jsonb_agg(jsonb_build_object('progress',l.progress,'planned_m',l.planned_m,'printed_m',l.printed_m,'remaining_m',l.planned_m-l.printed_m,'read_at',l.read_at))->0)
  into n,live from dtf_machine_live l join dtf_machines m on m.id=o.machine_id and m.id=l.machine_id and m.printexp_id=l.printer_key
  join dtf_printexp_links k on k.printer_key=l.printer_key and k.job_name=l.job_name and k.order_id=o.id
  where l.connection='connected' and l.activity='printing' and l.live_quality='consistent' and l.read_at between now()-interval '45 seconds' and now()+interval '5 seconds'
  and l.reader_diagnostic is distinct from 'preparing' and l.progress between 0 and 100 and l.planned_m>0 and l.printed_m between 0 and l.planned_m;
  if n<>1 then live:=null;end if;
 end if;
 return jsonb_build_object('live',live,'order_type',o.order_type,'press_total',o.press_qty_total,'press_done',o.press_qty_done,'promised_at',o.promised_at,
 'items',coalesce((select jsonb_agg(jsonb_build_object('product_name',i.product_name,'variant_name',i.variant_name,'quantity',i.quantity,'article_price',i.article_price,'print_price',i.print_price,'press_price',i.press_price) order by i.id) from dtf_order_items i where i.order_id=o.id),'[]'::jsonb),
 'payments',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'amount',p.amount,'method',p.method,'created_at',p.created_at) order by p.created_at desc) from dtf_payments p where p.order_id=o.id),'[]'::jsonb));
end $$;
revoke all on function public.dtf_client_order_insights(uuid) from public,anon,authenticated;
grant execute on function public.dtf_client_order_insights(uuid) to authenticated;
notify pgrst,'reload schema';

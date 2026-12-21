-- Factures et bons : commandes produits = quantité × prix de la pièce (pas de mètres) ;
-- facture « personnalisée » : lignes libres (ex. 1000 T-shirt × 200 DA) imprimées à la place des commandes.

alter table public.dtf_invoices add column if not exists display_mode text not null default 'real';
do $$begin
 if not exists(select 1 from pg_constraint where conname='dtf_invoices_display_mode_chk') then
  alter table public.dtf_invoices add constraint dtf_invoices_display_mode_chk check (display_mode in ('real','custom'));
 end if;
end$$;

create table if not exists public.dtf_invoice_custom_lines(
 id bigserial primary key,
 invoice_id uuid not null references public.dtf_invoices(id) on delete cascade,
 label text not null check (length(trim(label)) between 1 and 200),
 unit text check (unit is null or length(unit)<=30),
 quantity numeric not null check (quantity>0 and quantity<=100000000),
 unit_price numeric not null check (unit_price>=0 and unit_price<=1000000000),
 created_at timestamptz not null default now()
);
create index if not exists dtf_invoice_custom_lines_inv on public.dtf_invoice_custom_lines(invoice_id,id);
alter table public.dtf_invoice_custom_lines enable row level security;
revoke all on public.dtf_invoice_custom_lines from public,anon,authenticated;
revoke all on sequence public.dtf_invoice_custom_lines_id_seq from public,anon,authenticated;

create or replace function public.dtf_invoice_set_mode(p_inv uuid, p_mode text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare i dtf_invoices := dtf_inv_guard(p_inv);
begin
 if p_mode not in ('real','custom') then raise exception 'وضع غير صالح'; end if;
 update dtf_invoices set display_mode=p_mode where id=p_inv;
end $$;

create or replace function public.dtf_invoice_custom_save(p_inv uuid, p_line bigint, p_label text, p_qty numeric, p_unit_price numeric, p_unit text) returns bigint
language plpgsql security definer set search_path to 'public' as $$
declare i dtf_invoices := dtf_inv_guard(p_inv); rid bigint;
begin
 if length(trim(coalesce(p_label,''))) not between 1 and 200 then raise exception 'اكتب البيان'; end if;
 if p_qty is null or p_qty<=0 or p_qty>100000000 then raise exception 'الكمية غير صحيحة'; end if;
 if p_unit_price is null or p_unit_price<0 or p_unit_price<>round(p_unit_price,2) then raise exception 'سعر الوحدة غير صحيح'; end if;
 if p_line is null then
  if (select count(*) from dtf_invoice_custom_lines where invoice_id=p_inv)>=200 then raise exception 'عدد الأسطر كبير جداً'; end if;
  insert into dtf_invoice_custom_lines(invoice_id,label,unit,quantity,unit_price) values(p_inv,trim(p_label),nullif(trim(coalesce(p_unit,'')),''),p_qty,p_unit_price) returning id into rid;
 else
  update dtf_invoice_custom_lines set label=trim(p_label),unit=nullif(trim(coalesce(p_unit,'')),''),quantity=p_qty,unit_price=p_unit_price where id=p_line and invoice_id=p_inv returning id into rid;
  if rid is null then raise exception 'سطر غير موجود'; end if;
 end if;
 return rid;
end $$;

create or replace function public.dtf_invoice_custom_remove(p_line bigint) returns void
language plpgsql security definer set search_path to 'public' as $$
declare inv uuid; i dtf_invoices;
begin
 select invoice_id into inv from dtf_invoice_custom_lines where id=p_line; if inv is null then return; end if;
 i := dtf_inv_guard(inv); delete from dtf_invoice_custom_lines where id=p_line;
end $$;

create or replace function public.dtf_invoice_detail(p_inv uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare i dtf_invoices; c dtf_profiles; rows jsonb; lines jsonb; custom jsonb; sub numeric; lsum numeric; csum numeric; base numeric; tva numeric; ctva numeric; paid numeric;
begin
  if not dtf_is_staff_admin() then raise exception 'الفواتير خاصة بالمدير والمسيّر'; end if;
  select * into i from dtf_invoices where id = p_inv; if not found then raise exception 'فاتورة غير موجودة'; end if;
  select * into c from dtf_profiles where id = i.client_id;
  select coalesce(jsonb_agg(r order by (r->>'created_at')), '[]'::jsonb) into rows from (
    select jsonb_build_object('order_id', o.id, 'code', o.code, 'created_at', o.created_at, 'status', o.status, 'service', (select name from dtf_services where id = o.service_id),
      'order_type', o.order_type,
      'items', case when o.order_type='products' then coalesce((select jsonb_agg(jsonb_build_object('product_name', it.product_name, 'variant_name', it.variant_name, 'origin', it.origin, 'quantity', it.quantity,
                 'unit_price', it.article_price + it.print_price + it.press_price, 'total', it.quantity * (it.article_price + it.print_price + it.press_price)) order by it.id) from dtf_order_items it where it.order_id = o.id), '[]'::jsonb) else '[]'::jsonb end,
      'meters', coalesce(o.billed_meters, round(coalesce(o.final_length_cm, o.estimated_length_cm, 0) / 100, 2)),
      'price_per_meter', o.price_per_meter, 'print_amount', coalesce(o.print_amount, 0), 'gross_print_amount', coalesce(o.reward_gross_amount,o.print_amount,0), 'reward_discount_amount', coalesce(o.reward_discount_amount,0), 'delivery_fee', coalesce(o.delivery_fee, 0),
      'amount', case when x.free_redo then 0 else coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0) end,
      'paid', coalesce(o.amount_paid, 0), 'free_redo', x.free_redo,
      'files', (select string_agg(coalesce(im.file_name, 'ملف'), ' · ' order by im.created_at) from dtf_order_images im where im.order_id = o.id),
      'duplicate', exists (select 1 from dtf_invoice_orders y join dtf_orders o2 on o2.id = y.order_id
                           where y.invoice_id = i.id and o2.id <> o.id and dtf_order_fingerprint(o2.id) = dtf_order_fingerprint(o.id)
                             and dtf_order_fingerprint(o.id) not like '#%')) r
    from dtf_invoice_orders x join dtf_orders o on o.id = x.order_id where x.invoice_id = i.id) t;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label, 'amount', amount) order by id), '[]'::jsonb), coalesce(sum(amount), 0)
    into lines, lsum from dtf_invoice_lines where invoice_id = i.id;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label, 'unit', unit, 'quantity', quantity, 'unit_price', unit_price, 'total', round(quantity * unit_price, 2)) order by id), '[]'::jsonb),
         coalesce(sum(round(quantity * unit_price, 2)), 0)
    into custom, csum from dtf_invoice_custom_lines where invoice_id = i.id;
  select coalesce(sum((e->>'amount')::numeric), 0), coalesce(sum((e->>'paid')::numeric), 0) into sub, paid from jsonb_array_elements(rows) e;
  base := sub + lsum;
  tva := case when i.tva_enabled then round(base * i.tva_rate / 100, 2) else 0 end;
  ctva := case when i.tva_enabled then round(csum * i.tva_rate / 100, 2) else 0 end;
  return jsonb_build_object('invoice', to_jsonb(i), 'client', jsonb_build_object('id', c.id, 'name', c.full_name, 'client_code', c.client_code, 'phone', c.phone,
      'wilaya', c.wilaya, 'commune', c.commune, 'address', c.address),
    'orders', rows, 'lines', lines, 'custom_lines', custom,
    'totals', jsonb_build_object('reward_discount_amount', (select coalesce(sum((e->>'reward_discount_amount')::numeric),0) from jsonb_array_elements(rows) e where not (e->>'free_redo')::boolean), 'orders', sub, 'lines', lsum, 'base', base, 'tva', tva, 'total', base + tva, 'paid', paid, 'remaining', greatest(base + tva - paid, 0)),
    'custom_totals', jsonb_build_object('base', csum, 'tva', ctva, 'total', csum + ctva),
    'candidates', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'code', o.code, 'created_at', o.created_at, 'status', o.status, 'service', (select name from dtf_services where id = o.service_id),
        'amount', coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0)) order by o.created_at desc)
      from dtf_orders o where o.client_id = i.client_id and o.status not in ('cancelled', 'rejected')
        and not exists (select 1 from dtf_invoice_orders x where x.order_id = o.id)), '[]'::jsonb));
end $function$;

-- Une facture personnalisée doit avoir au moins une ligne libre avant le verrouillage.
create or replace function public.dtf_invoice_lock(p_inv uuid)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare i dtf_invoices := dtf_inv_guard(p_inv);
begin
  if not exists (select 1 from dtf_invoice_orders where invoice_id = p_inv) and not exists (select 1 from dtf_invoice_lines where invoice_id = p_inv) and not exists (select 1 from dtf_invoice_custom_lines where invoice_id = p_inv) then
    raise exception 'الفاتورة فارغة'; end if;
  if i.display_mode = 'custom' and not exists (select 1 from dtf_invoice_custom_lines where invoice_id = p_inv) then raise exception 'أضف أسطر الفاتورة المخصصة أولاً'; end if;
  update dtf_invoices set status = 'locked', locked_at = now(), locked_by = auth.uid() where id = p_inv;
end $function$;

-- Bon imprimeur : les commandes produits portent leurs articles (quantité × prix de la pièce).
do $$
declare d text; old_expr text := '||jsonb_build_object(''kind'',k,';
begin
 select pg_get_functiondef('public.dtf_printer_slip_card(uuid)'::regprocedure) into d;
 if position('''items_unit''' in d)>0 then return; end if;
 if position(old_expr in d)=0 then raise exception 'dtf_printer_slip_card: expression introuvable'; end if;
 execute replace(d, old_expr, '||case when o.order_type=''products'' then jsonb_build_object(''items_unit'',true,''order_type'',o.order_type,''items'',coalesce((select jsonb_agg(jsonb_build_object(''product_name'',i.product_name,''variant_name'',i.variant_name,''quantity'',i.quantity,''unit_price'',i.article_price+i.print_price+i.press_price) order by i.id) from dtf_order_items i where i.order_id=o.id),''[]''::jsonb)) else ''{}''::jsonb end'||old_expr);
end$$;

do $$declare f record;begin for f in select p.oid::regprocedure s from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('dtf_invoice_set_mode','dtf_invoice_custom_save','dtf_invoice_custom_remove') loop
 execute format('revoke all on function %s from public,anon',f.s); execute format('grant execute on function %s to authenticated',f.s); end loop; end$$;

notify pgrst,'reload schema';

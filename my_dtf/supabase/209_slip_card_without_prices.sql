-- Workshop slips carry no price: the printer account no longer receives any amount with the slip card.
-- Amounts stay available at the counter only (dtf_counter_card, read when the slip is scanned).
do $mig$
declare def text := pg_get_functiondef('public.dtf_printer_slip_card(uuid)'::regprocedure); a text; b text;
begin
  a := $a$case when k='counter' then jsonb_build_object('total',coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0),'paid',coalesce(o.amount_paid,0),'remaining',greatest(coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0)-coalesce(o.amount_paid,0),0),'price_per_meter',o.price_per_meter) else '{}'::jsonb end || $a$;
  b := $b$,'unit_price',i.article_price+i.print_price+i.press_price$b$;
  if position(a in def) > 0 then def := replace(def, a, ''); end if;
  if position(b in def) > 0 then def := replace(def, b, ''); end if;
  if def ~ 'print_amount|amount_paid|price' then raise exception 'slip_card inattendu'; end if;
  execute def;
end $mig$;

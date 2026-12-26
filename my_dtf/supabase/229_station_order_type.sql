-- 229 : la file de l'imprimeur indique le type de commande (articles à presser ou impression simple).
do $$
declare s text;a text:='''press_qty_total'', x.press_qty_total,';b text:='''order_type'', x.order_type, ''press_qty_total'', x.press_qty_total,';
begin
 select pg_get_functiondef('public.dtf_work_orders_confirmation()'::regprocedure) into s;
 if position(b in s)=0 then if position(a in s)=0 then raise exception 'ancre introuvable'; end if; execute replace(s,a,b); end if;
end $$;

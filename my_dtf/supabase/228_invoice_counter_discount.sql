-- 228 : la facture mensuelle montre la remise accordée au comptoir.
do $$
declare s text;a text:='''delivery_fee'', coalesce(o.delivery_fee, 0),';b text:='''delivery_fee'', coalesce(o.delivery_fee, 0), ''counter_discount'', coalesce(o.counter_discount,0),';
begin
 select pg_get_functiondef('public.dtf_invoice_detail(uuid)'::regprocedure) into s;
 if position(b in s)=0 then if position(a in s)=0 then raise exception 'ancre introuvable'; end if; execute replace(s,a,b); end if;
end $$;

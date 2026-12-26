-- Commande de produits terminée automatiquement par PrintExp (un seul fichier) : elle part au pressage tout de suite,
-- comme avec le bouton « انتهت الطباعة » (227). Avant, elle restait « printed » sans libération : bon bloqué, presse non prévenue (MD177).
do $$
declare d text; a text := '            case when o.status <> ''printing'' then '' (ملف إضافي)'' else '''' end);'; n int;
begin
  d := pg_get_functiondef('public.dtf_run_order_trg()'::regprocedure);
  if position('press_released_at' in d) > 0 then return; end if;
  n := (length(d) - length(replace(d, a, ''))) / length(a);
  if n <> 1 then raise exception 'ancre trouvée % fois', n; end if;
  execute replace(d, a, a || '
    update dtf_orders set press_released_at=now(),status=case when press_qty_total=0 then ''ready_pickup''::dtf_order_status else status end
      where id=oid and order_type=''products'' and status=''printed'' and press_released_at is null;
    if found then insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) select id,null,''printed'',status,case when press_qty_total>0 then ''انتهت الطباعة، أُرسلت إلى الضغط'' else ''انتهت طباعة كل الملفات'' end from dtf_orders where id=oid; end if;');
end $$;

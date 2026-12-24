-- 214 — Appli livreur : chaque commande de la tournée porte « group » (own_driver_group) pour afficher un seul colis par bon commun.
do $mig$
declare src text;
begin
  src := pg_get_functiondef('public.dtf_courier_my()'::regprocedure);
  if position('own_driver_group' in src) = 0 then
    src := replace(src, 'jsonb_agg(dtf_courier_card(id) order by case courier_state', 'jsonb_agg((dtf_courier_card(id) || jsonb_build_object(''group'', own_driver_group)) order by case courier_state');
    if position('own_driver_group' in src) = 0 then raise exception 'dtf_courier_my: motif introuvable'; end if;
    execute src;
  end if;
end $mig$;

-- Le client voit aussi le montant minimum pour qu'une commande compte dans le cycle (minimum_credit). Additif.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.dtf_rewards_my_snapshot()'::regprocedure);
  if position('s.minimum_credit' in d) = 0 then
    d := replace(d, '''minimum_use'',s.minimum_use,', '''minimum_use'',s.minimum_use,''minimum_credit'',s.minimum_credit,');
    execute d;
  end if;
end $$;

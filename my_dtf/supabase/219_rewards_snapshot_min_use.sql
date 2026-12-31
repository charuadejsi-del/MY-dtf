-- Le programme montre au client le montant minimum d'utilisation du coupon, le plafond et la validité
-- (déjà dans les réglages du cycle ; seul l'instantané du client ne les renvoyait pas). Additif.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.dtf_rewards_my_snapshot()'::regprocedure);
  if position('s.minimum_use' in d) = 0 then
    d := replace(d, '''discount_pct'',s.discount_pct,', '''discount_pct'',s.discount_pct,''minimum_use'',s.minimum_use,''discount_cap'',s.discount_cap,''valid_days'',s.valid_days,');
    execute d;
  end if;
end $$;

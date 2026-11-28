-- 018 — Fiches encre / poudre recréées vides (supprimées avec le stock le 28/11) + garde : une fiche absente ne bloque plus la consommation de film.
insert into dtf_supplies (kind, stock, alert, avg_price, alerted) values ('ink', 0, 1000, 0, true), ('powder', 0, 1000, 0, true)
on conflict (kind) do nothing;
-- dtf_supply_apply : ajoute « insert ... on conflict do nothing » de la fiche avant la mise à jour (voir base).

-- Sorties automatiques du « صندوق الاستلام » : une commande prise du casier à crédit
-- (box_state = 'credit', aucun argent dans le casier) disparaît toute seule dès qu'elle est
-- payée en totalité (comptoir, paiement de dette…) ou annulée. 'declared' (argent mis dans le
-- casier) reste à confirmer par l'admin. Additif et sans effet sur les montants.
create or replace function public.dtf_box_auto_clear() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if old.box_state = 'credit' and new.box_state = 'credit'
     and (new.status = 'cancelled'
          or coalesce(new.amount_paid, 0) + 0.001 >= coalesce(new.print_amount, 0) + coalesce(new.delivery_fee, 0)) then
    new.box_state := 'confirmed';
    new.box_confirmed_at := coalesce(new.box_confirmed_at, now());
    new.box_confirmed_by := coalesce(new.box_confirmed_by, auth.uid());
  end if;
  return new;
end $$;

drop trigger if exists dtf_box_auto_clear_trg on public.dtf_orders;
create trigger dtf_box_auto_clear_trg before update on public.dtf_orders
  for each row when (old.box_state = 'credit') execute function public.dtf_box_auto_clear();

-- Nettoyage de l'existant (mêmes conditions que le déclencheur).
update public.dtf_orders set box_state = 'confirmed', box_confirmed_at = coalesce(box_confirmed_at, now())
 where box_state = 'credit'
   and (status = 'cancelled' or coalesce(amount_paid, 0) + 0.001 >= coalesce(print_amount, 0) + coalesce(delivery_fee, 0));

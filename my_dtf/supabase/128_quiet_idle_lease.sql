-- 128 — Machines qui n'impriment pas : un relevé toutes les 10 min suffit (12/12/2026).
-- Le collecteur n'envoie plus qu'en cas de changement d'état ou toutes les 10 min quand la machine est arrêtée
-- ou déconnectée ; ce relevé reste valable 12 min (lease_until) pour les écrans et dtf_live_fresh().
-- En impression : inchangé (bail de 90 s seulement en mode événements).
CREATE OR REPLACE FUNCTION public.dtf_live_lease_trg()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
begin
  new.lease_until := case
    when new.read_at is null then null
    when coalesce(new.activity,'unknown') not in ('printing','paused') then new.read_at + interval '12 minutes'
    when exists (select 1 from public.dtf_machines m where m.id = new.machine_id and m.live_events) then new.read_at + interval '90 seconds'
  end;
  return new;
end $function$;
REVOKE ALL ON FUNCTION public.dtf_live_lease_trg() FROM PUBLIC, anon, authenticated;

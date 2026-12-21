-- 129 — Retour au bail de 123 (12/12/2026) : on retire l'envoi espacé des machines arrêtées/déconnectées (128).
CREATE OR REPLACE FUNCTION public.dtf_live_lease_trg()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
begin
  new.lease_until := case
    when new.read_at is not null and exists (select 1 from public.dtf_machines m where m.id = new.machine_id and m.live_events)
    then new.read_at + interval '90 seconds' end;
  return new;
end $function$;
REVOKE ALL ON FUNCTION public.dtf_live_lease_trg() FROM PUBLIC, anon, authenticated;

-- 204 — Commande manuelle : accepter une machine dont le service est secondaire (dtf_machines.services),
-- comme le fait déjà la file d'impression (dtf_machine_supports). Un seul contrôle change dans dtf_manual_commit.
do $mig$
declare
  f regprocedure := 'public.dtf_manual_commit(uuid,text,numeric,numeric,numeric,text,jsonb,timestamptz,boolean,text)'::regprocedure;
  src text := pg_get_functiondef(f);
  old_check text := 'from dtf_machines where active and service_id=p_service)';
  new_check text := 'from dtf_machines m where m.active and dtf_machine_supports(m.id,p_service))';
begin
  if position(new_check in src) > 0 then return; end if;
  if (length(src) - length(replace(src, old_check, ''))) <> length(old_check) then
    raise exception 'dtf_manual_commit: contrôle machine introuvable ou multiple';
  end if;
  execute replace(src, old_check, new_check);
end $mig$;

-- 124 — Corrections trouvées dans les journaux du 11/12/2026
-- 1. Messages internes de l'équipe : la règle RLS d'envoi existait mais le droit INSERT manquait (403 à chaque envoi).
--    Droit limité aux colonnes saisies ; sender_id reste auth.uid() par défaut et vérifié par la règle.
-- 2. Notifications personnelles : l'appli inscrit aussi le livreur (courier) et le comptoir (counter),
--    refusés par la règle (403) — ajoutés.
-- 3. Fonctions SECURITY DEFINER inutiles aux visiteurs non connectés : droit anon retiré.

grant insert (recipient_id, kind, body) on public.dtf_workforce_messages to authenticated;

drop policy if exists own_personal_device on public.dtf_personal_push_devices;
create policy own_personal_device on public.dtf_personal_push_devices for all to authenticated
  using ((user_id = (select auth.uid())) and (((app = 'client') and ((select dtf_my_role()) = 'client'::dtf_role))
     or ((app = 'pro') and ((select dtf_my_role()) = any (array['manager','designer','printer','counter','courier']::dtf_role[])))))
  with check ((user_id = (select auth.uid())) and (((app = 'client') and ((select dtf_my_role()) = 'client'::dtf_role))
     or ((app = 'pro') and ((select dtf_my_role()) = any (array['manager','designer','printer','counter','courier']::dtf_role[])))));

revoke execute on function public.dtf_set_live_events(uuid, boolean) from anon, public;
revoke execute on function public.dtf_live_lease_trg() from anon, public, authenticated;
grant execute on function public.dtf_set_live_events(uuid, boolean) to authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'dtf_machine_supports' loop
    execute format('revoke execute on function %s from anon, public', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

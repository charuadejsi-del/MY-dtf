-- 126 — Durcissement : retrait des droits jamais utilisés par l'API.
-- PostgREST n'emploie jamais TRUNCATE, TRIGGER ni REFERENCES ; TRUNCATE n'est pas soumis au RLS.
-- Les droits SELECT/INSERT/UPDATE/DELETE (filtrés par le RLS) ne changent pas.
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
  loop
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', t.relname);
  end loop;
end $$;

-- Tables créées plus tard (par postgres) : mêmes droits retirés par défaut.
alter default privileges for role postgres in schema public revoke truncate, trigger, references on tables from anon, authenticated;

-- Fonction interne inutile aux visiteurs non connectés.
revoke execute on function public.dtf_printexp_counts(uuid) from anon, public;
grant execute on function public.dtf_printexp_counts(uuid) to authenticated;

-- 123 — Mode « événements » pour les relevés machine (essai machine par machine, désactivé par défaut)
--
-- Principe : sur une machine où live_events = true, le PC n'envoie plus un relevé toutes les 9 s.
-- Il envoie à chaque vrai changement (début, pause, reprise, annulation, fin, connexion), quand
-- l'estimation s'écarte du réel, et sinon un renouvellement toutes les 60 s. Chaque relevé d'une
-- telle machine reste valable 90 s (lease_until), posé ici par un déclencheur : aucune modification
-- des fonctions d'écriture PrintExp, ni du calcul des mètres et des déductions de rouleau.
--
-- Les contrôles « relevé de moins de 45 s » acceptent désormais aussi un relevé dont le bail court
-- encore (fonction dtf_live_fresh). Pour une machine sans le mode, lease_until reste NULL :
-- le comportement est strictement identique à avant.

alter table public.dtf_machines add column if not exists live_events boolean not null default false;
alter table public.dtf_machine_live add column if not exists lease_until timestamptz;

create or replace function public.dtf_live_lease_trg() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  new.lease_until := case
    when new.read_at is not null and exists (select 1 from public.dtf_machines m where m.id = new.machine_id and m.live_events)
    then new.read_at + interval '90 seconds' end;
  return new;
end $$;

drop trigger if exists zz_live_lease on public.dtf_machine_live;
create trigger zz_live_lease before insert or update on public.dtf_machine_live
  for each row execute function public.dtf_live_lease_trg();

-- Relevé exploitable : récent (fenêtre habituelle de 45 s) OU couvert par un bail en cours.
create or replace function public.dtf_live_fresh(p_read timestamptz, p_upd timestamptz, p_lease timestamptz, p_window interval default interval '45 seconds')
returns boolean language sql stable set search_path to '' as $$
  select coalesce(
    (p_read between now() - p_window and now() + interval '15 seconds' and p_upd between now() - p_window and now() + interval '15 seconds')
    or (p_lease >= now() and p_read <= now() + interval '15 seconds'),
    false)
$$;
grant execute on function public.dtf_live_fresh(timestamptz, timestamptz, timestamptz, interval) to authenticated;

-- Interrupteur (gérant / admin).
create or replace function public.dtf_set_live_events(p_machine uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  if dtf_my_role() is null or dtf_my_role()::text not in ('admin','manager') then raise exception 'Réservé à la direction'; end if;
  update dtf_machines set live_events = coalesce(p_on, false) where id = p_machine;
  if not found then raise exception 'Machine introuvable'; end if;
  -- recalcul immédiat du bail du relevé courant
  update dtf_machine_live set lease_until = lease_until where machine_id = p_machine;
  return coalesce(p_on, false);
end $$;
grant execute on function public.dtf_set_live_events(uuid, boolean) to authenticated;

-- Remplacement des contrôles de fraîcheur de 45 s (chaque motif doit être trouvé le nombre de fois attendu).
do $patch$
declare
  rx text; def text; n int;
  p record;
begin
  for p in
    select * from (values
      ('public.dtf_active_print_clients()'::regprocedure,
        'l.read_at between now()-interval ''45 seconds'' and now()+interval ''15 seconds'' and l.updated_at between now()-interval ''45 seconds'' and now()+interval ''15 seconds''',
        'public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until)', 1),
      ('public.dtf_client_order_insights(uuid)'::regprocedure,
        'l.read_at between now()-interval ''45 seconds'' and now()+interval ''5 seconds''',
        'public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until)', 1),
      ('public.dtf_confirm_print_run(uuid,numeric,boolean)'::regprocedure,
        'l.read_at>=now()-interval ''45 seconds''',
        'public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until)', 1),
      ('public.dtf_industrial_assign(uuid,uuid)'::regprocedure,
        'l.read_at>=now()-interval ''45 seconds'' and l.updated_at>=now()-interval ''45 seconds''',
        'public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until)', 1),
      ('public.dtf_industrial_attach_preview(uuid,text,text)'::regprocedure,
        'read_at>=now()-interval ''45 seconds'' and updated_at>=now()-interval ''45 seconds''',
        'public.dtf_live_fresh(read_at,updated_at,lease_until)', 1),
      ('public.dtf_pending_cancel_assessments()'::regprocedure,
        'l.read_at>=now()-interval ''45 seconds''',
        'public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until)', 1),
      ('public.dtf_quality_assess(uuid,numeric,text,uuid)'::regprocedure,
        'l.read_at>=now()-interval ''45 seconds''',
        'public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until)', 1),
      ('public.dtf_run_order_trg()'::regprocedure,
        'l.read_at>=now()-interval ''45 seconds''',
        'public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until)', 2),
      ('nexus_push_private.dispatch(boolean)'::regprocedure,
        'l.read_at<now()-interval ''45 seconds'' or l.updated_at<now()-interval ''45 seconds''',
        'not public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until)', 1),
      ('nexus_push_private.dispatch(boolean)'::regprocedure,
        'l.read_at>=now()-interval ''45 seconds'' and l.updated_at>=now()-interval ''45 seconds''',
        'public.dtf_live_fresh(l.read_at,l.updated_at,l.lease_until)', 1)
    ) v(fn, lit, rep, expected)
  loop
    -- texte littéral -> motif : caractères spéciaux échappés, chaque espace = un ou plusieurs blancs
    rx := replace(regexp_replace(p.lit, '([.()+*?\[\]^$|{}\\])', '\\\1', 'g'), ' ', '\s+');
    def := pg_get_functiondef(p.fn);
    select count(*) into n from regexp_matches(def, rx, 'g');
    if n <> p.expected then
      raise exception 'Patch % : motif trouvé % fois au lieu de % — %', p.fn, n, p.expected, p.lit;
    end if;
    execute regexp_replace(def, rx, replace(p.rep, '\', '\\'), 'g');
  end loop;
end
$patch$;

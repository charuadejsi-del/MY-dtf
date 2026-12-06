-- 044 : code client 00001 (créé à l'inscription), ajouté aux cartes (comptoir, clients, bon, boîte, factures) ; nom de l'atelier.
alter table public.dtf_profiles add column if not exists client_code text unique;
create sequence if not exists public.dtf_client_code_seq;

-- Clients existants : dans l'ordre d'inscription.
do $$ declare r record; begin
  for r in select id from dtf_profiles where role = 'client' and client_code is null order by created_at, id loop
    update dtf_profiles set client_code = lpad(nextval('dtf_client_code_seq')::text, 5, '0') where id = r.id;
  end loop;
end $$;

create or replace function public.dtf_client_code_trg()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.role = 'client' and new.client_code is null then new.client_code := lpad(nextval('dtf_client_code_seq')::text, 5, '0'); end if;
  if tg_op = 'UPDATE' and old.client_code is not null and new.client_code is distinct from old.client_code and coalesce(current_setting('role', true), '') <> 'service_role' then
    new.client_code := old.client_code;   -- le code ne change jamais
  end if;
  return new;
end $$;
drop trigger if exists dtf_client_code on public.dtf_profiles;
create trigger dtf_client_code before insert or update on public.dtf_profiles for each row execute function public.dtf_client_code_trg();
revoke all on function public.dtf_client_code_trg() from public, anon, authenticated;

-- Ajout de client_code dans les cartes existantes (corps inchangés par ailleurs).
do $$
declare f record; d text;
begin
  for f in select * from (values
      ('dtf_counter_card(uuid)', '''client_name'', p.full_name,', '''client_name'', p.full_name, ''client_code'', p.client_code,'),
      ('dtf_clients_board(text)', '''name'', p.full_name,', '''name'', p.full_name, ''client_code'', p.client_code,'),
      ('dtf_clients_board(text)', 'or p.phone ilike', 'or p.client_code = q or p.phone ilike'),
      ('dtf_client_detail(uuid)', '''name'', p.full_name,', '''name'', p.full_name, ''client_code'', p.client_code,'),
      ('dtf_slip_card(uuid)', '''client_name'', c.full_name,', '''client_name'', c.full_name, ''client_code'', c.client_code,'),
      ('dtf_box_pending()', '''client'', p.full_name,', '''client'', p.full_name, ''client_code'', p.client_code,'),
      ('dtf_invoice_clients()', '''name'', p.full_name,', '''name'', p.full_name, ''client_code'', p.client_code,'),
      ('dtf_invoice_detail(uuid)', '''name'', c.full_name,', '''name'', c.full_name, ''client_code'', c.client_code,')
    ) v(fn, a, b) loop
    d := pg_get_functiondef(('public.' || f.fn)::regprocedure);
    if position(f.b in d) = 0 and position(f.a in d) > 0 then execute replace(d, f.a, f.b); end if;
  end loop;
end $$;

update public.dtf_settings set workshop_name = 'debieb Graphic' where id = 1;

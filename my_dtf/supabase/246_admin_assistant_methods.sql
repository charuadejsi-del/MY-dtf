-- 246 · debieb AI : méthodes de calcul retenues de Claude (accord du propriétaire, 29/12/2026).
-- Une méthode dit quelles lectures refaire et comment calculer, avec des étiquettes à la place des noms et des montants. Une phrase retenue « m12 » rejoue la méthode 12.
create table if not exists public.dtf_assistant_methods (
  id bigint generated always as identity primary key,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  method jsonb not null check (jsonb_typeof(method) = 'object' and pg_column_size(method) < 16000),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.dtf_assistant_methods enable row level security;
revoke all on public.dtf_assistant_methods from anon, authenticated;
grant select, insert, delete on public.dtf_assistant_methods to authenticated;
create policy "assistant methods read" on public.dtf_assistant_methods for select to authenticated using ((select public.dtf_my_role()) = 'admin');
create policy "assistant methods add" on public.dtf_assistant_methods for insert to authenticated with check (created_by = (select auth.uid()) and (select public.dtf_my_role()) = 'admin');
create policy "assistant methods remove" on public.dtf_assistant_methods for delete to authenticated using ((select public.dtf_my_role()) = 'admin');
create index if not exists dtf_assistant_methods_created_by_idx on public.dtf_assistant_methods (created_by);
alter table public.dtf_assistant_learned drop constraint if exists dtf_assistant_learned_label_check;
alter table public.dtf_assistant_learned add constraint dtf_assistant_learned_label_check check (label ~ '^[a-z][a-z0-9_]{1,23}$');

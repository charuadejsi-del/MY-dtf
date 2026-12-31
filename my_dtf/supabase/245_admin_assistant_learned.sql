-- 245 · debieb AI : phrases retenues de Claude (accord du propriétaire, 29/12/2026).
-- `key` est la phrase sans nom ni nombre (« شحال يسالي ‹W› ») ; `label` l'intention qu'elle porte. Partagé entre les comptes « مدير », jamais visible ailleurs.
create table if not exists public.dtf_assistant_learned (
  id bigint generated always as identity primary key,
  key text not null unique check (char_length(btrim(key)) between 2 and 300),
  label text not null check (label ~ '^[a-z_]{2,24}$'),
  source text not null default 'said' check (source in ('said','same')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.dtf_assistant_learned enable row level security;
revoke all on public.dtf_assistant_learned from anon, authenticated;
grant select, insert, update, delete on public.dtf_assistant_learned to authenticated;
create policy "assistant learned read" on public.dtf_assistant_learned for select to authenticated using ((select public.dtf_my_role()) = 'admin');
create policy "assistant learned add" on public.dtf_assistant_learned for insert to authenticated with check (created_by = (select auth.uid()) and (select public.dtf_my_role()) = 'admin');
create policy "assistant learned change" on public.dtf_assistant_learned for update to authenticated using ((select public.dtf_my_role()) = 'admin') with check ((select public.dtf_my_role()) = 'admin');
create policy "assistant learned remove" on public.dtf_assistant_learned for delete to authenticated using ((select public.dtf_my_role()) = 'admin');
create index if not exists dtf_assistant_learned_created_by_idx on public.dtf_assistant_learned (created_by);

-- Automatic invitation of new Gmail print-request senders (read by dtf-gmail-watch). Server only.
create table if not exists public.dtf_gmail_auto (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  since timestamptz not null default now(),
  daily_cap int not null default 30 check (daily_cap between 1 and 100),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.dtf_gmail_auto enable row level security;
revoke all on public.dtf_gmail_auto from anon, authenticated;
grant select, insert, update on public.dtf_gmail_auto to service_role;
insert into public.dtf_gmail_auto (id, since) values (1, '2026-12-23 00:00+01') on conflict (id) do nothing;

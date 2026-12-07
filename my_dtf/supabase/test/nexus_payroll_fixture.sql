create table if not exists public.dtf_attendance(id bigint generated always as identity primary key,user_id uuid not null references public.dtf_profiles(id),work_date date not null,clock_in timestamptz,clock_out timestamptz,auto_closed boolean not null default false);

-- Match production's explicit search path for the role helper.
alter function public.dtf_my_role() set search_path to public;
alter table public.dtf_print_runs add column if not exists started_at timestamptz;

create table if not exists public.dtf_attendance(id bigint generated always as identity primary key,user_id uuid not null references public.dtf_profiles(id),work_date date not null,clock_in timestamptz,clock_out timestamptz,auto_closed boolean not null default false);

-- Match production's explicit search path for the role helper.
alter function public.dtf_my_role() set search_path to public;
alter table public.dtf_print_runs add column if not exists started_at timestamptz;

alter table public.dtf_machines add column if not exists operator_id uuid;
create unique index dtf_industrial_one_machine on public.dtf_machines(assigned_operator_id) where assigned_operator_id is not null;
create table if not exists public.eco_machines(id uuid default gen_random_uuid(),operator_id uuid,active boolean);
create table if not exists public.dtf_machine_live(machine_id uuid,printer_key text,activity text,read_at timestamptz,updated_at timestamptz);
create table if not exists public.dtf_rolls(machine_id uuid,status text,code bigint,remaining_m numeric);
create table if not exists public.dtf_machine_handover(machine_id uuid,operator_id uuid,assigned_by uuid,started_at timestamptz,ended_at timestamptz,start_roll_code bigint,start_roll_m numeric,start_status text,end_roll_code bigint,end_roll_m numeric,end_status text);
alter table public.dtf_machine_live add column if not exists updated_at timestamptz;

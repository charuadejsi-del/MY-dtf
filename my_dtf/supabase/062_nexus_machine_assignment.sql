-- A machine is paired once by an admin. Only a paired PC holding its random
-- secret may claim its machine for the authenticated, clocked-in printer.
-- Multiple DTF machines may share one operator; preserve fast lookup.
drop index if exists public.dtf_industrial_one_machine;
create index dtf_industrial_operator_lookup on public.dtf_machines(assigned_operator_id) where assigned_operator_id is not null;
create schema nexus_station_private;
revoke all on schema nexus_station_private from public,anon,authenticated;
create table nexus_station_private.devices(machine_id uuid primary key references public.dtf_machines(id),printer_key text not null,device_name text not null,secret_hash bytea not null unique,paired_by uuid not null,paired_at timestamptz not null default now());
create table nexus_station_private.assignments(id uuid primary key default gen_random_uuid(),machine_id uuid not null references public.dtf_machines(id),worker_id uuid not null references public.dtf_profiles(id),device_name text not null,started_at timestamptz not null default clock_timestamp(),ended_at timestamptz,end_reason text,check(ended_at is null or ended_at>=started_at));
create unique index nexus_station_one_open on nexus_station_private.assignments(machine_id) where ended_at is null;
create index nexus_station_history on nexus_station_private.assignments(machine_id,started_at);
create table nexus_station_private.run_owner(run_id uuid primary key references public.dtf_print_runs(id) on delete cascade,assignment_id uuid not null references nexus_station_private.assignments(id),worker_id uuid not null references public.dtf_profiles(id));
alter table nexus_station_private.devices enable row level security;
alter table nexus_station_private.assignments enable row level security;
alter table nexus_station_private.run_owner enable row level security;
revoke all on all tables in schema nexus_station_private from public,anon,authenticated;
create function nexus_station_private.digest_token(p_token text) returns bytea language sql immutable set search_path='' as $$select pg_catalog.sha256(pg_catalog.convert_to(p_token,'UTF8'))$$;
create function public.dtf_station_pair(p_key text,p_name text,p_token text) returns uuid language plpgsql security definer set search_path='' as $$
declare m uuid;
begin
 if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'غير مسموح';end if;
 if p_key is null or length(trim(p_key)) not between 1 and 128 or p_name is null or length(trim(p_name)) not between 1 and 100 or p_token is null or length(p_token)<>64 or p_token !~ '^[0-9a-f]{64}$' then raise exception 'معلومات الحاسوب غير صالحة';end if;
 select id into strict m from public.dtf_machines where active and printexp_id=p_key for update;
 insert into nexus_station_private.devices(machine_id,printer_key,device_name,secret_hash,paired_by) values(m,p_key,trim(p_name),nexus_station_private.digest_token(p_token),auth.uid()) on conflict(machine_id) do update set printer_key=excluded.printer_key,device_name=excluded.device_name,secret_hash=excluded.secret_hash,paired_by=excluded.paired_by,paired_at=now();
 return m;
end$$;
create function nexus_station_private.assignment_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.assigned_operator_id is distinct from old.assigned_operator_id or new.active is distinct from old.active or new.printexp_id is distinct from old.printexp_id then
 update nexus_station_private.assignments set ended_at=greatest(started_at,clock_timestamp()),end_reason='assignment_changed' where machine_id=new.id and ended_at is null;
 end if;return new;
end$$;
create trigger nexus_station_assignment_changed after update of assigned_operator_id,active,printexp_id on public.dtf_machines for each row execute function nexus_station_private.assignment_changed();
create function public.dtf_station_claim(p_key text,p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();m public.dtf_machines;d nexus_station_private.devices;h nexus_station_private.assignments;ts timestamptz;
begin
 if u is null or public.dtf_my_role()::text is distinct from 'printer' then raise exception 'الربط للطابع فقط';end if;
 perform public.dtf_require_shift();
 if p_token is null or length(p_token)<>64 then raise exception 'الحاسوب غير موثق';end if;
 perform pg_catalog.pg_advisory_xact_lock(73001334);
 if exists(select 1 from public.eco_machines where operator_id=u and active) then raise exception 'العامل معيّن لآلة Eco-Solvent';end if;
 select * into m from public.dtf_machines where active and printexp_id=p_key for update;
 if not found then raise exception 'الآلة غير مربوطة';end if;
 select * into d from nexus_station_private.devices where machine_id=m.id and printer_key=p_key and secret_hash=nexus_station_private.digest_token(p_token);
 if not found then raise exception 'الحاسوب غير موثق — اطلب من المدير ربطه';end if;
 select * into h from nexus_station_private.assignments where machine_id=m.id and ended_at is null;
 if h.worker_id=u and m.assigned_operator_id=u then return jsonb_build_object('machine_id',m.id,'name',m.name,'started_at',h.started_at);end if;
 if m.assigned_operator_id is distinct from u and (exists(select 1 from public.dtf_orders o where o.machine_id=m.id and o.status='printing') or exists(select 1 from public.dtf_machine_live l where l.machine_id=m.id and l.printer_key=m.printexp_id and l.activity in ('printing','paused') and l.read_at>=now()-interval '45 seconds' and l.updated_at>=now()-interval '45 seconds')) then raise exception 'انتظر انتهاء الطبعة الجارية قبل نقل مسؤولية الآلة';end if;
 ts:=clock_timestamp();
 update nexus_station_private.assignments set ended_at=greatest(started_at,ts),end_reason='handover' where machine_id=m.id and ended_at is null;
 update public.dtf_machines set assigned_operator_id=u,operator_id=u where id=m.id;
 insert into nexus_station_private.assignments(machine_id,worker_id,device_name,started_at) values(m.id,u,d.device_name,ts);
 return jsonb_build_object('machine_id',m.id,'name',m.name,'started_at',ts);
end$$;
create function public.dtf_station_release(p_key text,p_token text) returns void language plpgsql security definer set search_path='' as $$
declare m public.dtf_machines;u uuid:=auth.uid();
begin
 if u is null or public.dtf_my_role()::text is distinct from 'printer' then raise exception 'غير مسموح';end if;
 select * into m from public.dtf_machines where printexp_id=p_key for update;
 if not found or p_token is null or length(p_token)<>64 or not exists(select 1 from nexus_station_private.devices where machine_id=m.id and printer_key=p_key and secret_hash=nexus_station_private.digest_token(p_token)) then raise exception 'الحاسوب غير موثق';end if;
 update nexus_station_private.assignments set ended_at=greatest(started_at,clock_timestamp()),end_reason='logout' where machine_id=m.id and worker_id=u and ended_at is null;
 if found then update public.dtf_machines set assigned_operator_id=null,operator_id=null where id=m.id and assigned_operator_id=u;end if;
end$$;
create function nexus_station_private.shift_closed() returns trigger language plpgsql security definer set search_path='' as $$
declare m uuid;
begin
 if new.clock_out is not null and old.clock_out is null then
  for m in select a.machine_id from nexus_station_private.assignments a where a.worker_id=new.user_id and a.ended_at is null and a.started_at<=new.clock_out order by a.machine_id loop
   perform 1 from public.dtf_machines where id=m for update;
   update nexus_station_private.assignments set ended_at=greatest(started_at,new.clock_out),end_reason='clock_out' where machine_id=m and worker_id=new.user_id and ended_at is null and started_at<=new.clock_out;
   if found then update public.dtf_machines set assigned_operator_id=null,operator_id=null where id=m and assigned_operator_id=new.user_id;end if;
  end loop;
 end if;
 return new;
end$$;
create trigger nexus_station_shift_closed after update of clock_out on public.dtf_attendance for each row execute function nexus_station_private.shift_closed();
create function nexus_station_private.capture_run_owner() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.machine_id is not null and new.started_at is not null then
 insert into nexus_station_private.run_owner(run_id,assignment_id,worker_id)
 select new.id,a.id,a.worker_id from nexus_station_private.assignments a where a.machine_id=new.machine_id and a.started_at<=new.started_at and (a.ended_at is null or new.started_at<a.ended_at) order by a.started_at desc limit 1 on conflict(run_id) do nothing;
 end if;return new;
exception when others then raise warning 'Nexus attribution skipped';return new;
end$$;
create trigger nexus_station_capture_run after insert on public.dtf_print_runs for each row execute function nexus_station_private.capture_run_owner();
create function public.dtf_station_overview() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();r text:=public.dtf_my_role()::text;
begin
 if u is null or coalesce(r,'client') not in ('admin','manager','printer') then raise exception 'غير مسموح';end if;
 return jsonb_build_object('devices',coalesce((select jsonb_agg(jsonb_build_object('machine_id',d.machine_id,'name',d.device_name,'printer_key',d.printer_key,'paired_at',d.paired_at)) from nexus_station_private.devices d where r in ('admin','manager') or exists(select 1 from public.dtf_machines m where m.id=d.machine_id and m.assigned_operator_id=u)),'[]'::jsonb),
 'assignments',coalesce((select jsonb_agg(to_jsonb(a) order by a.started_at desc) from (select a.* from nexus_station_private.assignments a where (r in ('admin','manager') or a.worker_id=u) and a.started_at>now()-interval '30 days' order by a.started_at desc limit 500)a),'[]'::jsonb),
 'runs',coalesce((select jsonb_agg(to_jsonb(x) order by x.started_at desc) from (select o.worker_id,p.machine_id,p.job_name,p.outcome,p.reported_m,p.started_at from nexus_station_private.run_owner o join public.dtf_print_runs p on p.id=o.run_id where (r in ('admin','manager') or o.worker_id=u) and p.started_at>now()-interval '30 days' order by p.started_at desc limit 1000)x),'[]'::jsonb));
end$$;
revoke all on all functions in schema nexus_station_private from public,anon,authenticated;
revoke all on function public.dtf_station_pair(text,text,text),public.dtf_station_claim(text,text),public.dtf_station_release(text,text),public.dtf_station_overview() from public,anon,authenticated;
grant execute on function public.dtf_station_pair(text,text,text),public.dtf_station_claim(text,text),public.dtf_station_release(text,text),public.dtf_station_overview() to authenticated;
-- Keep existing admin handover behavior but allow more than one DTF machine.
CREATE OR REPLACE FUNCTION public.dtf_industrial_assign(p_machine uuid, p_operator uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.dtf_machines; r public.dtf_rolls; ts timestamptz:=clock_timestamp();
begin
 if public.dtf_my_role() is distinct from 'admin' then raise exception 'التعيين خاص بالمدير'; end if;
 perform pg_catalog.pg_advisory_xact_lock(73001334);
 select * into m from public.dtf_machines where id=p_machine and active for update;
 if not found then raise exception 'الآلة غير متاحة'; end if;
 if m.assigned_operator_id is not distinct from p_operator then return; end if;
 if exists(select 1 from public.dtf_orders o where o.machine_id=m.id and o.status='printing') or exists(select 1 from public.dtf_machine_live l where l.machine_id=m.id and l.printer_key=m.printexp_id and l.activity in ('printing','paused') and l.read_at>=now()-interval '45 seconds' and l.updated_at>=now()-interval '45 seconds') then raise exception 'أنهِ الطباعة الجارية قبل تغيير العامل'; end if;
 if p_operator is not null then
  if exists(select 1 from public.eco_machines where operator_id=p_operator and active) then raise exception 'العامل معيّن لآلة Eco-Solvent';end if;
  if not exists(select 1 from public.dtf_profiles p where p.id=p_operator and p.role='printer' and p.active) then raise exception 'اختر طابعاً نشطاً'; end if;
 end if;
 select * into r from public.dtf_rolls where machine_id=m.id and status='active' limit 1;
 update public.dtf_machine_handover set ended_at=ts,end_roll_code=r.code,end_roll_m=r.remaining_m,end_status=m.status::text where machine_id=m.id and ended_at is null;
 update public.dtf_machines set assigned_operator_id=p_operator,operator_id=p_operator where id=m.id;
 if p_operator is not null then
  insert into public.dtf_machine_handover(machine_id,operator_id,assigned_by,started_at,start_roll_code,start_roll_m,start_status) values(m.id,p_operator,auth.uid(),ts,r.code,r.remaining_m,m.status::text);
  begin perform nexus_push_private.personal_event(p_operator,'pro','assignment'); exception when others then raise warning 'Assignment push failed'; end;
 end if;
end $function$;
notify pgrst,'reload schema';

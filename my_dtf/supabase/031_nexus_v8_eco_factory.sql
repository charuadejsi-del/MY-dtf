begin;
create table public.eco_machines (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 100),
 printer_key text not null unique check(printer_key ~ '^ECO-[A-Z0-9-]{1,40}$'),
 width_cm numeric not null check(width_cm>0 and width_cm<=500), width_verified boolean not null default false,
 model text, printhead text, heads integer check(heads between 1 and 16), collector text,
 operator_id uuid references public.dtf_profiles(id), active boolean not null default true,
 created_at timestamptz not null default now()
);
create unique index eco_operator_unique on public.eco_machines(operator_id) where active and operator_id is not null;
create table public.eco_materials (
 id uuid primary key default gen_random_uuid(), name text not null unique, price_m2 numeric check(price_m2>=0), active boolean not null default true
);
create table public.eco_rolls(
 id uuid primary key default gen_random_uuid(), machine_id uuid references public.eco_machines(id), material_id uuid not null references public.eco_materials(id),
 label text not null unique, width_cm numeric not null check(width_cm>0 and width_cm<=500), length_m numeric not null check(length_m>0 and length_m<=5000),
 remaining_m numeric not null check(remaining_m>=0 and remaining_m<=length_m), purchase_cost numeric not null check(purchase_cost>=0),
 supplier text, created_at timestamptz not null default now()
);
create unique index eco_one_roll on public.eco_rolls(machine_id) where machine_id is not null;
create table public.eco_live(
 machine_id uuid primary key references public.eco_machines(id), job_name text, activity text not null, connection text not null,
 progress numeric, width_m numeric, planned_m numeric, printed_m numeric, quality text, diagnostic text,
 read_at timestamptz not null, updated_at timestamptz not null default now(), run_key text
);
create table public.eco_runs(
 id uuid primary key default gen_random_uuid(), machine_id uuid not null references public.eco_machines(id), run_key text not null unique,
 job_name text, width_m numeric, planned_m numeric, reported_m numeric, outcome text not null, review boolean not null default true,
 started_at timestamptz, ended_at timestamptz not null, collector text, raw jsonb, confirmed_at timestamptz
);
create table public.eco_orders(
 id uuid primary key default gen_random_uuid(), code bigint generated always as identity unique, client_id uuid not null references public.dtf_profiles(id),
 material_id uuid not null references public.eco_materials(id), machine_id uuid references public.eco_machines(id), designer_id uuid references public.dtf_profiles(id),
 width_cm numeric not null check(width_cm>0 and width_cm<=500), length_cm numeric not null check(length_cm>0 and length_cm<=100000),
 quantity integer not null check(quantity between 1 and 10000), area_m2 numeric generated always as (width_cm*length_cm*quantity/10000) stored,
 price_m2 numeric not null check(price_m2>=0), extra_amount numeric not null default 0 check(extra_amount>=0),
 status text not null default 'new' check(status in ('new','design','approval','ready','printing','finishing','ready_pickup','delivered','cancelled')),
 note text, finish_note text, file_ref text, due_date date, priority integer not null default 0 check(priority between 0 and 2),
 paid numeric not null default 0 check(paid>=0), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.eco_moves(
 id uuid primary key default gen_random_uuid(), roll_id uuid not null references public.eco_rolls(id), machine_id uuid not null references public.eco_machines(id),
 run_id uuid unique references public.eco_runs(id), order_id uuid references public.eco_orders(id), meters numeric not null check(meters>0),
 kind text not null check(kind in ('print','waste')), cost numeric not null, actor uuid not null references public.dtf_profiles(id),
 created_at timestamptz not null default now(), note text
);
create table public.eco_order_events(
 id bigint generated always as identity primary key, order_id uuid not null references public.eco_orders(id), status text not null, actor uuid not null references public.dtf_profiles(id), created_at timestamptz not null default now()
);
do $$ declare t text; begin foreach t in array array['eco_machines','eco_materials','eco_rolls','eco_live','eco_runs','eco_orders','eco_moves','eco_order_events'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop; end $$;
insert into public.eco_machines(name,printer_key,width_cm) values('ECO-SOLVENT 01','ECO-01',180);
insert into public.eco_materials(name) values('Vinyle'),('Bâche'),('One Way Vision'),('Papier peint'),('Stickers'),('Lamination');
create function nexus_push_private.eco_collect(p_collector text,r jsonb,p_run boolean) returns void language plpgsql security definer set search_path='' as $$
declare m public.eco_machines; role_name text:=public.dtf_my_role()::text; w numeric; 
begin
 select * into m from public.eco_machines where printer_key=r->>'printer_key' and active;
 if m.id is null or m.collector is null or lower(m.collector)<>lower(coalesce(p_collector,'')) then raise exception 'Eco-Solvent: اربط اسم الكمبيوتر والمعرف من الإدارة'; end if;
 if role_name not in ('admin','manager','printer') or role_name is null or (role_name='printer' and m.operator_id is distinct from auth.uid()) then raise exception 'غير مسموح لهذه الآلة'; end if;
 if p_run then
  w:=nullif(r->'raw'->>'width_m','')::numeric;
  if w<=0 or w>m.width_cm/100 then w:=null; end if;
  insert into public.eco_runs(machine_id,run_key,job_name,width_m,planned_m,reported_m,outcome,review,started_at,ended_at,collector,raw)
  values(m.id,r->>'run_key',left(r->>'job_name',255),w,(r->>'planned_m')::numeric,(r->>'reported_m')::numeric,
    case when r->>'outcome' in ('completed','cancelled','failed','unknown') then r->>'outcome' else 'unknown' end,true,(r->>'started_at')::timestamptz,(r->>'ended_at')::timestamptz,left(p_collector,80),r->'raw')
  on conflict(run_key) do nothing;
 else
  w:=nullif(r->>'width_m','')::numeric;
  if w<=0 or w>m.width_cm/100 then w:=null;end if;
  insert into public.eco_live as l(machine_id,job_name,activity,connection,progress,width_m,planned_m,printed_m,quality,diagnostic,read_at,run_key)
  values(m.id,left(r->>'job_name',255),coalesce(r->>'activity','unknown'),coalesce(r->>'connection','unknown'),(r->>'progress')::numeric,w,(r->>'planned_m')::numeric,(r->>'printed_m')::numeric,r->>'live_quality',r->>'reader_diagnostic',(r->>'read_at')::timestamptz,r->>'live_run_key')
  on conflict(machine_id) do update set job_name=excluded.job_name,activity=excluded.activity,connection=excluded.connection,progress=excluded.progress,width_m=excluded.width_m,planned_m=excluded.planned_m,printed_m=excluded.printed_m,quality=excluded.quality,diagnostic=excluded.diagnostic,read_at=excluded.read_at,updated_at=now(),run_key=excluded.run_key where excluded.read_at>=l.read_at;
 end if;
end $$;
revoke all on function nexus_push_private.eco_collect(text,jsonb,boolean) from public,anon,authenticated;
create function public.eco_board() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare role_name text:=public.dtf_my_role()::text; u uuid:=auth.uid(); manager boolean:=role_name in ('admin','manager'); 
begin
 if u is null or role_name is null then raise exception 'غير مسموح';end if;
 return jsonb_build_object(
 'machines',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('live',to_jsonb(l),'roll',(select to_jsonb(r)-'purchase_cost'-'supplier' from public.eco_rolls r where r.machine_id=m.id))) from public.eco_machines m left join public.eco_live l on l.machine_id=m.id where manager or (role_name='printer' and m.operator_id=u)), '[]'::jsonb),
 'materials',coalesce((select jsonb_agg(case when role_name in ('printer','designer') then to_jsonb(t)-'price_m2' else to_jsonb(t) end order by t.name) from public.eco_materials t where active or manager),'[]'::jsonb),
 'rolls',coalesce((select jsonb_agg(to_jsonb(r) order by created_at desc) from public.eco_rolls r where manager),'[]'::jsonb),
 'orders',coalesce((select jsonb_agg(case when role_name in ('printer','designer') then to_jsonb(o)-'price_m2'-'extra_amount'-'paid' else to_jsonb(o) end order by o.priority desc,o.created_at desc) from (select * from public.eco_orders where manager or (role_name='client' and client_id=u) or (role_name='designer' and designer_id=u) or (role_name='printer' and machine_id in(select id from public.eco_machines where operator_id=u and active)) order by priority desc,created_at desc limit 200) o),'[]'::jsonb),
 'runs',coalesce((select jsonb_agg(to_jsonb(r)-'raw' order by ended_at desc) from (select * from public.eco_runs where manager or (role_name='printer' and machine_id in(select id from public.eco_machines where operator_id=u and active)) order by ended_at desc limit 100) r),'[]'::jsonb),
 'moves',coalesce((select jsonb_agg(to_jsonb(x)) from (select * from public.eco_moves where manager order by created_at desc limit 200)x),'[]'::jsonb)
 );
end $$;
create function public.eco_configure(p_id uuid,p_name text,p_width numeric,p_verified boolean,p_collector text,p_operator uuid,p_model text,p_head text,p_heads integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.dtf_my_role()::text not in ('admin','manager') or auth.uid() is null then raise exception 'غير مسموح';end if;
 if p_operator is not null and not exists(select 1 from public.dtf_profiles where id=p_operator and active and role='printer') then raise exception 'عامل غير صالح';end if;
 if exists(select 1 from public.eco_live where machine_id=p_id and activity in ('printing','paused') and read_at>=now()-interval '45 seconds') then raise exception 'الآلة تطبع حالياً';end if;
 update public.eco_machines set name=trim(p_name),width_cm=p_width,width_verified=p_verified,collector=nullif(trim(p_collector),''),operator_id=p_operator,model=nullif(trim(p_model),''),printhead=nullif(trim(p_head),''),heads=p_heads where id=p_id;
 if not found then raise exception 'الآلة غير موجودة';end if;
end $$;
create function public.eco_material_save(p_id uuid,p_name text,p_price numeric) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.dtf_my_role()::text not in ('admin','manager') or auth.uid() is null then raise exception 'غير مسموح';end if;
 if p_id is null then insert into public.eco_materials(name,price_m2) values(trim(p_name),p_price);
 else update public.eco_materials set name=trim(p_name),price_m2=p_price where id=p_id;end if;
end $$;
create function public.eco_add_roll(p_label text,p_material uuid,p_width numeric,p_length numeric,p_cost numeric,p_supplier text) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.dtf_my_role()::text not in ('admin','manager') or auth.uid() is null then raise exception 'غير مسموح';end if;
 insert into public.eco_rolls(label,material_id,width_cm,length_m,remaining_m,purchase_cost,supplier) values(trim(p_label),p_material,p_width,p_length,p_length,p_cost,p_supplier);
end $$;
create function public.eco_mount_roll(p_machine uuid,p_roll uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.eco_machines; r public.eco_rolls;
begin
 if public.dtf_my_role()::text not in ('admin','manager') or auth.uid() is null then raise exception 'غير مسموح';end if;
 select * into m from public.eco_machines where id=p_machine for update;
 select * into r from public.eco_rolls where id=p_roll for update;
 if m.id is null or r.id is null or r.remaining_m<=0 or r.width_cm>m.width_cm or (r.machine_id is not null and r.machine_id<>p_machine) then raise exception 'الرولو غير مناسب';end if;
 if exists(select 1 from public.eco_live where machine_id=p_machine and activity in ('printing','paused') and read_at>=now()-interval '45 seconds') then raise exception 'الآلة تطبع حالياً';end if;
 if exists(select 1 from public.eco_runs where machine_id=p_machine and confirmed_at is null) then raise exception 'راجع الطبعات قبل تغيير الرولو';end if;
 update public.eco_rolls set machine_id=null where machine_id=p_machine;
 update public.eco_rolls set machine_id=p_machine where id=p_roll;
end $$;
create function public.eco_order_create(p_material uuid,p_width numeric,p_length numeric,p_qty integer,p_note text,p_finish text,p_file text,p_client uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare t public.eco_materials; client uuid; oid uuid; role_name text:=public.dtf_my_role()::text;
begin
 if auth.uid() is null or role_name not in ('admin','manager','client') then raise exception 'غير مسموح';end if;
 client:=case when role_name='client' then auth.uid() else p_client end;
 if not exists(select 1 from public.dtf_profiles where id=client and role='client' and active) then raise exception 'زبون غير صالح';end if;
 select * into t from public.eco_materials where id=p_material and active;
 if t.id is null or t.price_m2 is null then raise exception 'لم يُحدد سعر المادة بعد';end if;
 insert into public.eco_orders(client_id,material_id,width_cm,length_cm,quantity,price_m2,note,finish_note,file_ref) values(client,p_material,p_width,p_length,p_qty,t.price_m2,left(p_note,2000),left(p_finish,1000),left(p_file,500)) returning id into oid;
 insert into public.eco_order_events(order_id,status,actor) values(oid,'new',auth.uid());return oid;
end $$;
create function public.eco_order_step(p_id uuid,p_status text,p_machine uuid default null,p_designer uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare o public.eco_orders; role_name text:=public.dtf_my_role()::text; manager boolean:=role_name in ('admin','manager');
begin
 if auth.uid() is null or role_name is null then raise exception 'غير مسموح';end if;
 select * into o from public.eco_orders where id=p_id for update;
 if o.id is null then raise exception 'الطلبية غير موجودة';end if;
 if not(manager or (role_name='designer' and o.designer_id=auth.uid() and p_status='approval') or (role_name='client' and o.client_id=auth.uid() and p_status='ready' and o.status='approval') or (role_name='printer' and p_status in ('printing','finishing','ready_pickup') and exists(select 1 from public.eco_machines where id=o.machine_id and operator_id=auth.uid() and active))) then raise exception 'غير مسموح';end if;
 if not ((o.status='new' and p_status='design') or (o.status='design' and p_status='approval') or (o.status='approval' and p_status='ready') or (o.status='ready' and p_status='printing') or (o.status='printing' and p_status='finishing') or (o.status='finishing' and p_status='ready_pickup') or (o.status='ready_pickup' and p_status='delivered') or (manager and p_status='cancelled' and o.status not in ('delivered','cancelled'))) then raise exception 'انتقال غير صالح';end if;
 if p_machine is not null and (not manager or not exists(select 1 from public.eco_machines where id=p_machine and active and width_cm>=o.width_cm)) then raise exception 'آلة غير مناسبة';end if;
 if p_designer is not null and (not manager or not exists(select 1 from public.dtf_profiles where id=p_designer and active and role='designer')) then raise exception 'مصمم غير مناسب';end if;
 if p_status='printing' and coalesce(p_machine,o.machine_id) is null then raise exception 'حدد الآلة';end if;
 update public.eco_orders set status=p_status,machine_id=coalesce(p_machine,machine_id),designer_id=coalesce(p_designer,designer_id),updated_at=now() where id=p_id;
 insert into public.eco_order_events(order_id,status,actor) values(p_id,p_status,auth.uid());
end $$;
create function public.eco_confirm_run(p_run uuid,p_roll uuid,p_meters numeric,p_kind text,p_order uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare x public.eco_runs;r public.eco_rolls;m public.eco_machines;role_name text:=public.dtf_my_role()::text;
begin
 if auth.uid() is null or role_name not in ('admin','manager') then raise exception 'تأكيد Eco-Solvent للإدارة فقط';end if;
 select * into x from public.eco_runs where id=p_run for update;
 if x.id is null or x.confirmed_at is not null then raise exception 'الطبعة غير موجودة أو مؤكدة مسبقاً';end if;
 select * into m from public.eco_machines where id=x.machine_id for update;
 select * into r from public.eco_rolls where id=p_roll for update;
 if r.id is null or r.machine_id is distinct from m.id or p_meters is null or p_meters<=0 or p_meters>r.remaining_m or p_kind not in ('print','waste') then raise exception 'تحقق من الرولو والأمتار';end if;
 if exists(select 1 from public.eco_live where machine_id=m.id and activity in ('printing','paused') and read_at>=now()-interval '45 seconds' and job_name=x.job_name) then raise exception 'قد تكون الطبعة مستمرة';end if;
 if p_order is not null and not exists(select 1 from public.eco_orders where id=p_order and machine_id=m.id and material_id=r.material_id) then raise exception 'الطلبية لا تطابق الرولو والآلة';end if;
 insert into public.eco_moves(roll_id,machine_id,run_id,order_id,meters,kind,cost,actor) values(r.id,m.id,x.id,p_order,p_meters,p_kind,round(p_meters*r.purchase_cost/r.length_m,2),auth.uid());
 update public.eco_rolls set remaining_m=remaining_m-p_meters where id=r.id;
 update public.eco_runs set confirmed_at=now(),review=false where id=x.id;
end $$;
do $$ declare f regprocedure; begin foreach f in array array['public.eco_board()'::regprocedure,'public.eco_configure(uuid,text,numeric,boolean,text,uuid,text,text,integer)'::regprocedure,'public.eco_material_save(uuid,text,numeric)'::regprocedure,'public.eco_add_roll(text,uuid,numeric,numeric,numeric,text)'::regprocedure,'public.eco_mount_roll(uuid,uuid)'::regprocedure,'public.eco_order_create(uuid,numeric,numeric,integer,text,text,text,uuid)'::regprocedure,'public.eco_order_step(uuid,text,uuid,uuid)'::regprocedure,'public.eco_confirm_run(uuid,uuid,numeric,text,uuid)'::regprocedure] loop execute format('revoke all on function %s from public,anon',f);execute format('grant execute on function %s to authenticated',f);end loop;end $$;
CREATE OR REPLACE FUNCTION public.dtf_printexp_report(p_collector text, p_live jsonb, p_runs jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb; mid uuid; acked text[] := '{}'; rid uuid; m numeric; margin numeric; oc text; rev boolean;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager','printer') then raise exception 'Réservé à l''équipe'; end if;
  select coalesce(printexp_margin_cm, 0) / 100 into margin from dtf_settings where id = 1;
  for r in select * from jsonb_array_elements(coalesce(p_live, '[]')) loop
    if upper(coalesce(r->>'printer_key','')) like 'ECO-%' then
      perform nexus_push_private.eco_collect(p_collector,r,false);
      continue;
    end if;
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if dtf_my_role()='printer' then perform dtf_industrial_require_machine(mid); end if;
    insert into dtf_machine_live as l (printer_key, machine_id, printer_name, source, connection, activity, job_name, progress, printed_m, planned_m, collector, read_at, updated_at, remaining_seconds, copies_done, copies_total, live_quality, live_run_key, reader_diagnostic, speed_m_h)
    values (r->>'printer_key', mid, r->>'printer_name', coalesce(r->>'source','unknown'), coalesce(r->>'connection','unknown'), coalesce(r->>'activity','unknown'),
            r->>'job_name', (r->>'progress')::numeric, (r->>'printed_m')::numeric, (r->>'planned_m')::numeric, left(p_collector, 80), (r->>'read_at')::timestamptz, now(), case when (r->>'remaining_seconds') ~ '^[0-9]{1,6}$' then (r->>'remaining_seconds')::integer end, case when (r->>'copies_done') ~ '^[0-9]{1,5}$' then (r->>'copies_done')::integer end, case when (r->>'copies_total') ~ '^[0-9]{1,5}$' then (r->>'copies_total')::integer end, case when r->>'live_quality' in ('consistent','ambiguous') then r->>'live_quality' else 'unknown' end, case when r->>'activity' in ('printing','paused') then nullif(left(r->>'live_run_key',256),'') end, left(r->>'reader_diagnostic',120), case when (r->>'speed_m_h') ~ '^[0-9]{1,4}([.][0-9]{1,4})?$' and r->>'live_quality'='consistent' and r->>'activity'='printing' then (r->>'speed_m_h')::numeric end)
    on conflict (printer_key) do update set machine_id = excluded.machine_id, printer_name = excluded.printer_name, source = excluded.source,
      connection = excluded.connection, activity = excluded.activity, job_name = excluded.job_name, progress = excluded.progress,
      printed_m = excluded.printed_m, planned_m = excluded.planned_m, collector = excluded.collector, read_at = excluded.read_at, updated_at = now(), remaining_seconds=excluded.remaining_seconds, copies_done=excluded.copies_done, copies_total=excluded.copies_total, live_quality=excluded.live_quality, live_run_key=excluded.live_run_key, reader_diagnostic=excluded.reader_diagnostic, speed_m_h=excluded.speed_m_h
      where excluded.read_at >= l.read_at;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p_runs, '[]')) loop
    if upper(coalesce(r->>'printer_key','')) like 'ECO-%' then
      perform nexus_push_private.eco_collect(p_collector,r,true);
      acked := acked || (r->>'run_key');
      continue;
    end if;
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if dtf_my_role()='printer' then perform dtf_industrial_require_machine(mid); end if;
    oc := coalesce(r->>'outcome','unknown');
    rev := coalesce((r->>'needs_review')::boolean, false);
    rid := null;
    insert into dtf_print_runs (run_key, printer_key, machine_id, source, source_run_id, job_name, planned_m, reported_m, outcome, started_at, ended_at, needs_review, review_note, collector, raw)
    values (r->>'run_key', r->>'printer_key', mid, coalesce(r->>'source','unknown'), r->>'source_run_id', r->>'job_name', (r->>'planned_m')::numeric, (r->>'reported_m')::numeric,
            oc, (r->>'started_at')::timestamptz, (r->>'ended_at')::timestamptz, rev, r->>'review_note', left(p_collector, 80), r->'raw')
    on conflict (run_key) do nothing
    returning id into rid;
    m := (r->>'reported_m')::numeric;
    if rid is not null and exists(select 1 from dtf_print_runs a join dtf_print_runs b on b.id=rid where a.machine_id=b.machine_id and a.printer_key=b.printer_key and a.collector=b.collector and a.job_name=b.job_name and a.planned_m=b.planned_m and a.ended_at=b.started_at and a.counted_in_stock and a.reported_m<b.reported_m) then
      rev:=true;
      update dtf_print_runs set needs_review=true,review_note='تم خصم جزء سابق مرتبط بهذه الطبعة؛ يلزم تدقيق المخزون' where id=rid;
    end if;
    if rid is not null and not rev and mid is not null and dtf_printexp_counts(mid) and coalesce(m, 0) > 0 then
      m := round(m + margin, 3);
      perform dtf_consume_film(m, case when oc = 'completed' then 'print' else 'waste' end::dtf_move_kind, null,
        'PrintExp: ' || coalesce(r->>'job_name', '—') || case oc when 'completed' then '' when 'cancelled' then ' (أُلغيت)' when 'failed' then ' (فشلت)' else ' (نتيجة غير معروفة)' end, mid);
      update dtf_print_runs set counted_in_stock = true, deducted_m = m where id = rid;
    end if;
    if rid is not null then perform nexus_push_private.integrity_reconcile(rid); end if;
    acked := acked || (r->>'run_key');
  end loop;
  return acked;
end $function$;
commit;
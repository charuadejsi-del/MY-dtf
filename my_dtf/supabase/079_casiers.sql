-- 079: physical red and green storage bins. Separate from the night pickup box.
create schema if not exists nexus_bins_private;
revoke all on schema nexus_bins_private from public,anon,authenticated;
create table if not exists public.dtf_bins(
 id uuid primary key default gen_random_uuid(),
 color text not null check(color in ('red','green')),
 number int not null check(number between 1 and 999),
 code text not null unique,
 active boolean not null default true,
 unique(color,number),check(code='DGBOX:'||case color when 'red' then 'R' else 'G' end||':'||number)
);
create table if not exists public.dtf_bin_assignments(
 id uuid primary key default gen_random_uuid(),bin_id uuid not null references public.dtf_bins(id),order_id uuid not null references public.dtf_orders(id),
 assigned_by uuid not null,assigned_at timestamptz not null default now(),released_by uuid,released_at timestamptz,
 release_reason text check(release_reason in ('to_green','delivered','cancelled','moved','manual')),
 release_note text,check((released_at is null)=(release_reason is null))
);
create unique index if not exists dtf_bin_single_active on public.dtf_bin_assignments(bin_id) where released_at is null;
create index if not exists dtf_bin_order_active on public.dtf_bin_assignments(order_id) where released_at is null;
create table if not exists public.dtf_bin_settings(id bool primary key default true check(id),red_count int not null default 80 check(red_count between 1 and 999),green_count int not null default 80 check(green_count between 1 and 999),alert_days int not null default 7 check(alert_days between 1 and 365));
insert into public.dtf_bin_settings(id) values(true) on conflict do nothing;
insert into public.dtf_bins(color,number,code) select c,n,'DGBOX:'||case c when 'red' then 'R' else 'G' end||':'||n from (values('red'),('green'))x(c) cross join generate_series(1,80)n on conflict do nothing;
alter table public.dtf_orders add column if not exists bins_required boolean not null default false;
alter table public.dtf_bins enable row level security;
alter table public.dtf_bin_assignments enable row level security;
alter table public.dtf_bin_settings enable row level security;
revoke all on public.dtf_bins,public.dtf_bin_assignments,public.dtf_bin_settings from public,anon,authenticated;
create or replace function nexus_bins_private.info(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('required',o.bins_required,'red',coalesce((select jsonb_agg(b.number order by b.number) from public.dtf_bin_assignments a join public.dtf_bins b on b.id=a.bin_id where a.order_id=o.id and a.released_at is null and b.color='red'),'[]'::jsonb),'green',coalesce((select jsonb_agg(b.number order by b.number) from public.dtf_bin_assignments a join public.dtf_bins b on b.id=a.bin_id where a.order_id=o.id and a.released_at is null and b.color='green'),'[]'::jsonb)) from public.dtf_orders o where o.id=p_order
$$;
create or replace function nexus_bins_private.require_role(p_roles text[]) returns void language plpgsql stable security definer set search_path='' as $$
begin if auth.uid() is null or not coalesce(public.dtf_my_role()::text=any(p_roles),false) then raise exception 'غير مسموح' using errcode='42501';end if;end$$;
create or replace function nexus_bins_private.parse(p_code text,p_color text default null) returns uuid language plpgsql stable security definer set search_path='' as $$
declare c text:=upper(trim(translate(coalesce(p_code,''),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'))); m text[];k text;n int;b uuid;
begin
 if c~'^[0-9]{1,3}$' and p_color in ('red','green') then k:=p_color;n:=c::int;
 else m:=regexp_match(c,'^(?:DGBOX:)?([RG]):?([0-9]{1,3})$');if m is null then raise exception 'رمز الصندوق غير صحيح';end if;k:=case m[1] when 'R' then 'red' else 'green' end;n:=m[2]::int;end if;
 if p_color is not null and k<>p_color then
 if k='green' then raise exception 'هذا صندوق أخضر — امسح صندوقاً أحمر';else raise exception 'هذا صندوق أحمر — امسح صندوقاً أخضر';end if;end if;
 select id into b from public.dtf_bins where color=k and number=n and active;
 if b is null then raise exception 'الصندوق غير موجود أو غير مفعّل';end if;return b;
end$$;
create or replace function nexus_bins_private.allocate(p_order uuid,p_bin uuid) returns void language plpgsql security definer set search_path='' as $$
declare b public.dtf_bins;a public.dtf_bin_assignments;code bigint;
begin
 select * into b from public.dtf_bins where id=p_bin and active for update;if b.id is null then raise exception 'الصندوق غير متاح';end if;
 select * into a from public.dtf_bin_assignments where bin_id=b.id and released_at is null;
 if a.id is not null then if a.order_id=p_order then return;end if;select o.code into code from public.dtf_orders o where o.id=a.order_id;raise exception 'الصندوق % % مشغول بالطلبية MD%',case b.color when 'red' then 'الأحمر' else 'الأخضر' end,b.number,code;end if;
 insert into public.dtf_bin_assignments(bin_id,order_id,assigned_by) values(b.id,p_order,auth.uid());
end$$;
create or replace function public.dtf_bin_assign_red(p_order uuid,p_bin_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.dtf_orders;b uuid;
begin
 perform nexus_bins_private.require_role(array['admin','manager','counter']);perform public.dtf_require_shift();
 select * into o from public.dtf_orders where id=p_order for update;
 if o.id is null or not o.bins_required or o.order_source<>'counter' or o.order_type<>'products' or o.status not in ('new','in_design','ready_to_print','printing','printed') or exists(select 1 from public.dtf_bin_assignments a join public.dtf_bins b on b.id=a.bin_id where a.order_id=o.id and b.color='green' and a.released_at is null) then raise exception 'الطلبية لا تقبل صندوقاً أحمر';end if;
 b:=nexus_bins_private.parse(p_bin_code,'red');perform nexus_bins_private.allocate(o.id,b);
 return nexus_bins_private.info(o.id);
end$$;
-- This new wrapper preserves the original order/payment/stock implementation and is atomic.
create or replace function public.dtf_bin_create_product_order(p_draft uuid,p_service text,p_length_cm numeric,p_items jsonb,p_promised timestamptz,p_needs_design boolean,p_paid numeric,p_method text,p_note text,p_bins text[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.dtf_manual_drafts;o public.dtf_orders;b uuid;ids uuid[];
begin
 perform public.dtf_manual_require_counter();
 if coalesce(cardinality(p_bins),0) not between 1 and 80 then raise exception 'اختر صندوقاً أحمر واحداً على الأقل';end if;
 select * into d from public.dtf_manual_drafts where id=p_draft and created_by=auth.uid() for update;
 if d.id is null then raise exception 'مسودة غير موجودة';end if;
 if d.committed_at is not null then
  if not exists(select 1 from public.dtf_orders where id=d.id and bins_required) then raise exception 'هذه طلبية قديمة';end if;
  return public.dtf_counter_card(d.id);
 end if;
 select array_agg(distinct nexus_bins_private.parse(x,'red')) into ids from unnest(p_bins)x;
 if cardinality(ids)<>cardinality(p_bins) then raise exception 'الصندوق مكرر';end if;
 perform 1 from public.dtf_bins where id=any(ids) order by id for update;
 perform public.dtf_counter_create_product_order(p_draft,p_service,p_length_cm,p_items,p_promised,p_needs_design,p_paid,p_method,p_note);
 update public.dtf_orders set bins_required=true where id=d.id and order_source='counter' and order_type='products' returning * into o;
 if o.id is null then raise exception 'طلبية غير صالحة';end if;
 foreach b in array ids loop perform nexus_bins_private.allocate(o.id,b);end loop;
 return public.dtf_counter_card(o.id);
end$$;
create or replace function public.dtf_bins_put_green(p_order uuid,p_bin_codes text[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.dtf_orders;role text;b uuid;ids uuid[];
begin
 perform nexus_bins_private.require_role(array['admin','manager','counter','presser','printer']);perform public.dtf_require_shift();role:=public.dtf_my_role()::text;
 if coalesce(cardinality(p_bin_codes),0) not between 1 and 80 then raise exception 'اختر صندوقاً أخضر واحداً على الأقل';end if;
 select * into o from public.dtf_orders where id=p_order for update;
 if o.id is null or not o.bins_required or o.order_source<>'counter' or o.order_type<>'products' or o.status not in ('printed','ready_pickup') or o.press_released_at is null or o.press_qty_done<>o.press_qty_total then raise exception 'لم تكتمل جميع مراحل الإنتاج';end if;
 if role='printer' and (o.press_qty_total<>0 or o.printer_id is distinct from auth.uid()) then raise exception 'هذه الطلبية ليست في اختصاصك';end if;
 if role='presser' and o.press_qty_total=0 then raise exception 'هذه الطلبية لا تحتاج ضغطاً';end if;
 select array_agg(distinct nexus_bins_private.parse(x,'green')) into ids from unnest(p_bin_codes)x;
 if cardinality(ids)<>cardinality(p_bin_codes) then raise exception 'الصندوق مكرر';end if;
 perform 1 from public.dtf_bins where id=any(ids) order by id for update;
 foreach b in array ids loop perform nexus_bins_private.allocate(o.id,b);end loop;
 update public.dtf_bin_assignments a set released_at=now(),released_by=auth.uid(),release_reason='to_green' from public.dtf_bins b where a.order_id=o.id and a.bin_id=b.id and b.color='red' and a.released_at is null;
 update public.dtf_orders set status='ready_pickup' where id=o.id and status='printed';
 return nexus_bins_private.info(o.id);
end$$;
create or replace function public.dtf_bin_put_green(p_order uuid,p_bin_code text) returns jsonb language sql security definer set search_path='' as $$select public.dtf_bins_put_green(p_order,array[p_bin_code])$$;
create or replace function public.dtf_bin_move(p_assignment uuid,p_bin_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.dtf_bin_assignments;o public.dtf_orders;k text;b uuid;
begin
 perform nexus_bins_private.require_role(array['admin','manager']);perform public.dtf_require_shift();
 select * into a from public.dtf_bin_assignments where id=p_assignment;
 if a.id is null then raise exception 'التخصيص غير موجود';end if;
 select * into o from public.dtf_orders where id=a.order_id for update;
 select * into a from public.dtf_bin_assignments where id=p_assignment and released_at is null for update;
 if a.id is null or o.status in ('delivered','cancelled','rejected') then raise exception 'التخصيص غير نشط';end if;
 select color into k from public.dtf_bins where id=a.bin_id;
 b:=nexus_bins_private.parse(p_bin_code,k);
 if b=a.bin_id then return nexus_bins_private.info(o.id);end if;
 perform 1 from public.dtf_bins where id in(a.bin_id,b) order by id for update;
 perform nexus_bins_private.allocate(o.id,b);
 update public.dtf_bin_assignments set released_at=now(),released_by=auth.uid(),release_reason='moved' where id=a.id;
 return nexus_bins_private.info(o.id);
end$$;
create or replace function public.dtf_bin_release(p_assignment uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare a public.dtf_bin_assignments;k text;
begin
 perform nexus_bins_private.require_role(array['admin','manager']);perform public.dtf_require_shift();
 if length(trim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'اكتب سبب التفريغ';end if;
 select * into a from public.dtf_bin_assignments where id=p_assignment;
 if a.id is null then raise exception 'التخصيص غير موجود';end if;
 perform 1 from public.dtf_orders where id=a.order_id for update;
 select * into a from public.dtf_bin_assignments where id=p_assignment and released_at is null for update;
 if a.id is null then return;end if;
 select color into k from public.dtf_bins where id=a.bin_id;
 update public.dtf_bin_assignments set released_at=now(),released_by=auth.uid(),release_reason='manual',release_note=trim(p_reason) where id=a.id;
 if k='green' and not exists(select 1 from public.dtf_bin_assignments x join public.dtf_bins b on b.id=x.bin_id where x.order_id=a.order_id and x.released_at is null and b.color='green') then
 update public.dtf_orders set status='printed' where id=a.order_id and status='ready_pickup';
 end if;
end$$;
create or replace function public.dtf_bins_board() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform nexus_bins_private.require_role(array['admin','manager','counter']);
 return jsonb_build_object('settings',(select to_jsonb(s) from public.dtf_bin_settings s where id),'bins',coalesce((select jsonb_agg(to_jsonb(b)||jsonb_build_object('assignment_id',a.id,'order_id',a.order_id,'order_code',o.code,'client_name',p.full_name,'assigned_at',a.assigned_at,'late',b.color='green' and a.assigned_at<now()-make_interval(days=>(select alert_days from public.dtf_bin_settings where id))) order by b.color,b.number) from public.dtf_bins b left join public.dtf_bin_assignments a on a.bin_id=b.id and a.released_at is null left join public.dtf_orders o on o.id=a.order_id left join public.dtf_profiles p on p.id=o.client_id where b.active),'[]'::jsonb));
end$$;
create or replace function public.dtf_bin_lookup(p_code text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare b uuid;
begin perform nexus_bins_private.require_role(array['admin','manager','counter']);b:=nexus_bins_private.parse(p_code);
 return (select x from jsonb_array_elements(public.dtf_bins_board()->'bins')x where x->>'id'=b::text);
end$$;
create or replace function public.dtf_bins_config(p_red int,p_green int,p_alert int) returns void language plpgsql security definer set search_path='' as $$
begin
 perform nexus_bins_private.require_role(array['admin','manager']);perform public.dtf_require_shift();
 if p_red is null or p_green is null or p_alert is null or p_red not between 1 and 999 or p_green not between 1 and 999 or p_alert not between 1 and 365 then raise exception 'إعدادات غير صحيحة';end if;
 perform 1 from public.dtf_bin_settings where id for update;
 perform 1 from public.dtf_bins order by id for update;
 if exists(select 1 from public.dtf_bins b join public.dtf_bin_assignments a on a.bin_id=b.id and a.released_at is null where b.number>case b.color when 'red' then p_red else p_green end) then raise exception 'لا يمكن تعطيل صندوق مشغول';end if;
 insert into public.dtf_bins(color,number,code) select c,n,'DGBOX:'||case c when 'red' then 'R' else 'G' end||':'||n from (values('red',p_red),('green',p_green))x(c,lim) cross join lateral generate_series(1,lim)n on conflict do nothing;
 update public.dtf_bins set active=number<=case color when 'red' then p_red else p_green end;
 update public.dtf_bin_settings set red_count=p_red,green_count=p_green,alert_days=p_alert where id;
end$$;
create or replace function public.dtf_bin_ready_queue() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare role text;
begin perform nexus_bins_private.require_role(array['admin','manager','counter','presser','printer']);role:=public.dtf_my_role()::text;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'code',o.code,'bins',nexus_bins_private.info(o.id)) order by o.created_at) from public.dtf_orders o where o.bins_required and o.status='printed' and o.press_released_at is not null and o.press_qty_done=o.press_qty_total and (role in ('admin','manager','counter') or role='presser' and o.press_qty_total>0 or role='printer' and o.press_qty_total=0 and o.printer_id=auth.uid())),'[]'::jsonb);
end$$;
create or replace function public.dtf_bin_order_info(p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare role text;
begin perform nexus_bins_private.require_role(array['admin','manager','counter','presser','printer','designer']);role:=public.dtf_my_role()::text;
 if role in ('admin','manager','counter') or role='presser' and exists(select 1 from public.dtf_orders where id=p_order and order_type='products' and press_qty_total>0) or role in ('printer','designer') and public.dtf_can_see_order(p_order) then return nexus_bins_private.info(p_order);end if;raise exception 'غير مسموح' using errcode='42501';
end$$;
-- Preserve original completion/financial paths; hold only explicitly managed new orders before pickup.
create or replace function nexus_bins_private.hold_ready() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not new.bins_required then return new;end if;
 if new.status='ready_pickup' and not exists(select 1 from public.dtf_bin_assignments a join public.dtf_bins b on b.id=a.bin_id where a.order_id=new.id and a.released_at is null and b.color='green') then new.status:='printed';end if;
 if new.status='printed' and new.press_qty_done=new.press_qty_total then new.slip_due_at:=null;end if;
 return new;
end$$;
do $$begin if not exists(select 1 from pg_trigger where tgname='zzzz_nexus_bins_hold' and tgrelid='public.dtf_orders'::regclass) then create trigger zzzz_nexus_bins_hold before update on public.dtf_orders for each row execute function nexus_bins_private.hold_ready();end if;end$$;
create or replace function nexus_bins_private.release_terminal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status is distinct from old.status and new.status in ('delivered','cancelled','rejected') then
 update public.dtf_bin_assignments set released_at=now(),released_by=auth.uid(),release_reason=case new.status when 'delivered' then 'delivered' else 'cancelled' end where order_id=new.id and released_at is null;
 end if;return null;
end$$;
do $$begin if not exists(select 1 from pg_trigger where tgname='nexus_bins_release_terminal' and tgrelid='public.dtf_orders'::regclass) then create trigger nexus_bins_release_terminal after update of status on public.dtf_orders for each row execute function nexus_bins_private.release_terminal();end if;end$$;
revoke all on all functions in schema nexus_bins_private from public,anon,authenticated;
revoke all on function public.dtf_bin_assign_red(uuid,text),public.dtf_bin_create_product_order(uuid,text,numeric,jsonb,timestamptz,boolean,numeric,text,text,text[]),public.dtf_bins_put_green(uuid,text[]),public.dtf_bin_put_green(uuid,text),public.dtf_bin_move(uuid,text),public.dtf_bin_release(uuid,text),public.dtf_bins_board(),public.dtf_bin_lookup(text),public.dtf_bins_config(int,int,int),public.dtf_bin_ready_queue(),public.dtf_bin_order_info(uuid) from public,anon,authenticated;
grant execute on function public.dtf_bin_assign_red(uuid,text),public.dtf_bin_create_product_order(uuid,text,numeric,jsonb,timestamptz,boolean,numeric,text,text,text[]),public.dtf_bins_put_green(uuid,text[]),public.dtf_bin_put_green(uuid,text),public.dtf_bin_move(uuid,text),public.dtf_bin_release(uuid,text),public.dtf_bins_board(),public.dtf_bin_lookup(text),public.dtf_bins_config(int,int,int),public.dtf_bin_ready_queue(),public.dtf_bin_order_info(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.dtf_counter_card(p_order uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select dtf_counter_card_base_046(p_order)||jsonb_build_object('bins',nexus_bins_private.info(o.id),'order_source',o.order_source,'order_type',o.order_type,'promised_at',o.promised_at,'deposit',o.deposit,
 'press_qty_done',o.press_qty_done,'press_qty_total',o.press_qty_total,'items',coalesce((select jsonb_agg(to_jsonb(i)-'purchase_price' order by i.id) from dtf_order_items i where i.order_id=o.id),'[]'))
 from dtf_orders o where o.id=p_order $function$
;
CREATE OR REPLACE FUNCTION public.dtf_counter_lookup(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c text := regexp_replace(coalesce(p_code,''), '[^0-9]', '', 'g'); oid uuid;
begin
  if not dtf_is_counter() then raise exception 'غير مسموح'; end if;
  if upper(trim(coalesce(p_code,'')))~'^(DGBOX:|[RG]:?[0-9]+$|MG[0-9]+$)' then raise exception 'امسح رمز الطلبية وليس رمز الصندوق أو المجموعة';end if;
  if length(c) = 0 then raise exception 'رمز فارغ'; end if;
  select id into oid from dtf_orders where pickup_code = c;
  if oid is null and length(c) <= 7 then
    select id into oid from dtf_orders where code::text = c and delivery_mode = 'pickup';
  end if;
  if oid is null then raise exception 'لا توجد طلبية بهذا الرمز'; end if;
  return dtf_counter_card(oid);
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_printer_slip_access(p_order uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select auth.uid() is not null and nexus_group_private.group_id(p_order) is null and exists(select 1 from dtf_orders o where o.id=p_order and
 (dtf_my_role()::text in ('admin','manager') or (dtf_my_role()::text='printer' and
 (o.printer_id=auth.uid() or (o.printer_id is null and exists(select 1 from dtf_machines m where m.id=o.machine_id and m.active and m.assigned_operator_id=auth.uid())))))
 and (not o.bins_required or o.status<>'printed' or o.press_qty_done<o.press_qty_total)
 and o.status in ('printed','ready_pickup','shipped','delivered') and
 (o.order_type<>'products' or o.press_released_at is not null)) $function$
;
CREATE OR REPLACE FUNCTION public.dtf_work_orders_confirmation()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is null or dtf_my_role() is null or dtf_my_role()='client' then raise exception 'غير مسموح';end if;
 if dtf_my_role() not in ('admin','manager','designer','printer') then return coalesce((select jsonb_agg(to_jsonb(w)) from dtf_work_orders() w),'[]'::jsonb);end if;
 return coalesce((select jsonb_agg(to_jsonb(w)||dtf_confirmation_info(w.id)||jsonb_build_object('bins',nexus_bins_private.info(w.id))) from dtf_work_orders() w),'[]'::jsonb);
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_press_station_queue()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in ('presser','admin','manager'),false) then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
 'id',o.id,'code',o.code,'bins',nexus_bins_private.info(o.id),'service_id',o.service_id,'promised_at',o.promised_at,'status',o.status,
 'press_qty_done',o.press_qty_done,'press_qty_total',o.press_qty_total,'print_ready',o.press_released_at is not null,'received',o.press_received_at is not null,
 'received_at',o.press_received_at,'received_by_name',(select full_name from dtf_profiles where id=o.press_received_by),
 'released_at',o.press_released_at,'finished_at',case when o.press_qty_done=o.press_qty_total then (select max(created_at) from dtf_press_events where order_id=o.id) end,
 'legacy_unallocated',o.press_qty_done-coalesce((select sum(i.press_done) from dtf_order_items i where i.order_id=o.id and i.press_required),0),
 'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'product_name',i.product_name,'variant_name',i.variant_name,'quantity',i.quantity,'origin',i.origin,'press_done',i.press_done) order by i.id) from dtf_order_items i where i.order_id=o.id and i.press_required),'[]'::jsonb))
 order by o.promised_at nulls last,o.code)
 from dtf_orders o where o.order_type='products' and o.press_qty_total>0 and
 ((o.status in ('new','in_design','ready_to_print','printing','printed') and o.press_qty_done<o.press_qty_total)
 or (o.status in ('ready_pickup','delivered','shipped') and o.press_qty_done=o.press_qty_total and exists(select 1 from dtf_press_events e where e.order_id=o.id and e.created_at >= date_trunc('day',now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers')))),'[]'::jsonb);
end $function$
;
notify pgrst,'reload schema';

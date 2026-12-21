-- Additional dependencies absent from the disposable minimal fixture.
alter table dtf_orders add column if not exists reject_reason text;
CREATE OR REPLACE FUNCTION public.dtf_claim_order(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if dtf_my_role() is distinct from 'designer' then raise exception 'خاص بالمصممين'; end if;
  perform dtf_require_shift();
  update dtf_orders set status = 'in_design', designer_id = auth.uid()
   where id = p_order and status = 'new' and designer_id is null and (order_kind = 'design' or return_reason is not null);
  if not found then raise exception 'أخذ مصمم آخر هذه الطلبية أو لم تعد متاحة'; end if;
end $function$
;

-- Minimal disposable dependencies for the real client RPC from migration 045.
create table if not exists dtf_machine_live(machine_id uuid,printer_key text,job_name text,activity text,read_at timestamptz,printed_m numeric);
alter table dtf_orders add column if not exists ship_phone text,add column if not exists ship_wilaya text,add column if not exists ship_address text,add column if not exists ship_wilaya_code int,add column if not exists ship_fee numeric;
create table if not exists dtf_ship_rates(wilaya_code int,desk numeric,home numeric);
create table if not exists dtf_ship_communes(wilaya_code int,name text,desk numeric,home numeric);
create or replace function dtf_wilaya_code(text) returns int language sql as $$select 16$$;
create or replace function dtf_notify_designers(uuid,text,text) returns void language plpgsql as $$begin return;end$$;
create or replace function public.dtf_create_order(p_estimated_length_cm numeric, p_delivery_mode public.dtf_delivery_mode, p_delivery_fee numeric,
  p_ship_name text, p_ship_phone text, p_ship_wilaya text, p_ship_commune text, p_ship_address text, p_note text, p_kind text default 'design', p_service text default 'dtf')
returns public.dtf_orders language plpgsql security definer set search_path to 'public' as $function$
declare p record; o dtf_orders; wc int; fee numeric := 0; r dtf_ship_rates; cm dtf_ship_communes; yal boolean; est numeric; svc text := coalesce(nullif(p_service, ''), 'dtf');
begin
  if dtf_my_role() is distinct from 'client' then raise exception 'Compte client requis'; end if;
  if coalesce(p_kind, 'design') not in ('design', 'ready') then raise exception 'نوع طلبية غير صالح'; end if;
  if not exists (select 1 from dtf_services where id = svc and active) then raise exception 'هذه الخدمة غير متوفرة حالياً'; end if;
  select * into p from dtf_price(p_estimated_length_cm, auth.uid(), svc);
  select default_carrier = 'yalidine' into yal from dtf_ship_config where id = 1;
  if p_delivery_mode <> 'pickup' then
    wc := dtf_wilaya_code(p_ship_wilaya);
    select * into r from dtf_ship_rates where wilaya_code = wc;
    select * into cm from dtf_ship_communes where wilaya_code = wc and lower(name) = lower(trim(coalesce(p_ship_commune, ''))) limit 1;
    est := coalesce(case when p_delivery_mode = 'stopdesk' then coalesce(cm.desk, r.desk) else coalesce(cm.home, r.home) end, 0);
    fee := case when coalesce(yal, false) then 0 else est end;
  end if;
  insert into dtf_orders (client_id, estimated_length_cm, price_per_meter, billed_meters,
    print_amount, delivery_mode, delivery_fee, ship_name, ship_phone, ship_wilaya, ship_commune, ship_address, client_note, ship_wilaya_code, order_kind, ship_fee, service_id)
  values (auth.uid(), p_estimated_length_cm, p.price_per_meter, p.billed_meters, p.print_amount, p_delivery_mode, fee,
    p_ship_name, p_ship_phone, p_ship_wilaya, p_ship_commune, p_ship_address, p_note, wc, coalesce(p_kind, 'design'), nullif(est, 0), svc)
  returning * into o;
  return o;
end $function$;
create or replace function public.dtf_submit_order(p_order uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare o dtf_orders;
begin
  select * into o from dtf_orders where id = p_order and client_id = auth.uid() for update;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if o.status <> 'new' then return; end if;
  if not exists (select 1 from dtf_order_images where order_id = p_order) then raise exception 'ارفع ملفاتك أولاً'; end if;
  if o.order_kind = 'ready' then
    update dtf_orders set status = 'ready_to_print', final_length_cm = estimated_length_cm, printer_id = null where id = p_order;
  else
    perform dtf_notify_designers(p_order, 'طلبية جديدة للتصميم #' || o.code, o.billed_meters || ' م');
  end if;
end $function$;
-- A genuine pre-migration order, to prove there is no retrospective confirmation.
insert into auth.users(id) values('00000000-0000-0000-0000-000000000099');
insert into dtf_profiles(id,role,full_name,phone) values('00000000-0000-0000-0000-000000000099','client','Ancienne commande','0550000199');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000099',false);
select (dtf_create_order(100,'pickup',0,null,null,null,null,null,'avant migration','ready','dtf')).id;
select set_config('request.jwt.claim.sub','',false);

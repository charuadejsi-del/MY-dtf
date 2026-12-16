-- Synthetic schema: real production RPC bodies captured for focused concurrency testing.
-- No production data, credentials or network connections.
CREATE SCHEMA auth;
CREATE SCHEMA extensions;
CREATE SCHEMA nexus_security_private;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT current_setting('test.uid',true)::uuid $$;
CREATE FUNCTION public.dtf_my_role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('test.role',true) $$;
CREATE FUNCTION public.dtf_machine_supports(uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE TABLE public.dtf_profiles(id uuid PRIMARY KEY,full_name text);
CREATE TABLE public.dtf_machines(id uuid PRIMARY KEY,active boolean NOT NULL,assigned_operator_id uuid,status text,code integer,name text);
CREATE TABLE public.dtf_orders(id uuid PRIMARY KEY,status text,needs_confirmation boolean NOT NULL DEFAULT false,printer_id uuid,machine_id uuid,service_id text,claimed_at timestamptz,claim_prev_machine uuid);
CREATE TABLE public.dtf_order_events(order_id uuid,actor_id uuid,from_status text,to_status text,note text);
CREATE TABLE nexus_security_private.staff_pin_attempts(user_id uuid PRIMARY KEY,window_start timestamptz NOT NULL,failures integer NOT NULL CHECK(failures BETWEEN 1 AND 5));
CREATE TABLE nexus_security_private.alerts(kind text,bucket timestamptz,at timestamptz,severity text,observed_count bigint,PRIMARY KEY(kind,bucket));
CREATE OR REPLACE FUNCTION public.dtf_order_claim(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o dtf_orders; mid uuid; who text;
begin
  if dtf_my_role() is distinct from 'printer' then raise exception 'خاص بالطابع'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.status <> 'ready_to_print' then raise exception 'الطلبية لم تعد في الطابور'; end if;
  if o.needs_confirmation then raise exception 'هذه الطلبية تحتاج تأكيداً قبل الطباعة'; end if;
  if o.printer_id is not null and o.printer_id <> auth.uid() then
    who := (select full_name from dtf_profiles where id = o.printer_id);
    raise exception 'أخذها % قبلك', coalesce(who, 'طابع آخر');
  end if;
  if o.printer_id = auth.uid() then return jsonb_build_object('ok', true, 'machine_id', o.machine_id); end if;
  select id into mid from dtf_machines
  where active and assigned_operator_id = auth.uid() and dtf_machine_supports(id, o.service_id) and (o.machine_id is null or id = o.machine_id)
  order by (status in ('down','maintenance')), code limit 1;
  if mid is null then raise exception 'لا توجد آلة عندك تطبع هذه الخدمة'; end if;
  update dtf_orders set printer_id = auth.uid(), claimed_at = now(), claim_prev_machine = machine_id, machine_id = mid
  where id = p_order and status = 'ready_to_print' and printer_id is null;
  if not found then raise exception 'أخذها طابع آخر قبلك'; end if;
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), o.status, o.status, 'أنا أعملها — ' || coalesce((select full_name from dtf_profiles where id = auth.uid()), '') || ' · ' || coalesce((select name from dtf_machines where id = mid), ''));
  return jsonb_build_object('ok', true, 'machine_id', mid);
end $function$;
CREATE OR REPLACE FUNCTION nexus_security_private.staff_pin_verify(p_user uuid, p_pin text, p_hash text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE t timestamptz:=clock_timestamp(); w timestamptz; n integer;
BEGIN
 IF p_user IS NULL OR p_hash IS NULL THEN RETURN 400; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('staff-pin:'||p_user::text,0));
 SELECT window_start,failures INTO w,n FROM nexus_security_private.staff_pin_attempts WHERE user_id=p_user;
 IF w IS NULL OR w<=t-interval '15 minutes' THEN w:=t;n:=0;END IF;
 IF n>=5 THEN RETURN 429;END IF;
 IF p_pin IS NOT NULL AND p_pin ~ '^[0-9]{4,6}$' AND extensions.crypt(p_pin,p_hash) IS NOT DISTINCT FROM p_hash THEN
  DELETE FROM nexus_security_private.staff_pin_attempts WHERE user_id=p_user;
  RETURN 200;
 END IF;
 n:=n+1;
 INSERT INTO nexus_security_private.staff_pin_attempts(user_id,window_start,failures) VALUES(p_user,w,n)
 ON CONFLICT(user_id) DO UPDATE SET window_start=excluded.window_start,failures=excluded.failures;
 IF n>=5 THEN
  INSERT INTO nexus_security_private.alerts(kind,bucket,at,severity,observed_count)
  VALUES('pin_limit',date_trunc('hour',t),t,'high',1) ON CONFLICT(kind,bucket) DO NOTHING;
  RETURN 429;
 END IF;
 RETURN 400;
END $function$;
CREATE TABLE test_pin_results(status integer);
CREATE TABLE test_claim_results(success boolean);
CREATE TABLE test_hash(hash text);
INSERT INTO test_hash VALUES(extensions.crypt('7319',extensions.gen_salt('bf',4)));
INSERT INTO dtf_profiles SELECT md5('printer-'||g)::uuid,'Synthetic operator '||g FROM generate_series(0,99) g;
INSERT INTO dtf_machines SELECT md5('machine-'||g)::uuid,true,md5('printer-'||g)::uuid,'ready',g,'Synthetic machine '||g FROM generate_series(0,99) g;
INSERT INTO dtf_orders(id,status,service_id) VALUES('11111111-1111-4111-8111-111111111111','ready_to_print','dtf');
-- Catch only the expected business-level contention denial, not arbitrary errors.
CREATE FUNCTION test_claim(p_worker integer) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 PERFORM set_config('test.uid',md5('printer-'||p_worker)::uuid::text,true);
 PERFORM set_config('test.role','printer',true);
 PERFORM public.dtf_order_claim('11111111-1111-4111-8111-111111111111');
 RETURN true;
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM LIKE 'أخذها % قبلك' OR SQLERRM='أخذها طابع آخر قبلك' THEN RETURN false; END IF;
 RAISE;
END $$;

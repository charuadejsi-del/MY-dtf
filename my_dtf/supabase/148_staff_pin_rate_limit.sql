-- Persistent, per-account PIN failure limit. No change to PrintExp or station switch tokens.
-- HTTP failures use PostgREST response.status instead of an exception, so failed counters commit.
CREATE TABLE IF NOT EXISTS nexus_security_private.staff_pin_attempts(
 user_id uuid PRIMARY KEY,
 window_start timestamptz NOT NULL,
 failures integer NOT NULL CHECK(failures BETWEEN 1 AND 5)
);
ALTER TABLE nexus_security_private.staff_pin_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE nexus_security_private.staff_pin_attempts FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION nexus_security_private.staff_pin_verify(p_user uuid,p_pin text,p_hash text)
RETURNS integer LANGUAGE plpgsql VOLATILE SET search_path='' AS $fn$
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
END $fn$;
REVOKE ALL ON FUNCTION nexus_security_private.staff_pin_verify(uuid,text,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION nexus_security_private.staff_pin_guard(p_pin text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path='' AS $fn$
DECLARE u uuid:=auth.uid(); h text; status integer; r text:=public.dtf_my_role()::text;
BEGIN
 IF u IS NULL OR r IS NULL OR r='client' THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('staff-pin:'||u::text,0));
 SELECT pin_hash INTO h FROM public.dtf_staff_pins WHERE user_id=u;
 IF h IS NULL THEN RAISE EXCEPTION 'اختر رمزك السري أولاً';END IF;
 status:=nexus_security_private.staff_pin_verify(u,p_pin,h);
 IF status=200 THEN RETURN true;END IF;
 PERFORM set_config('response.status',status::text,true);
 RETURN false;
END $fn$;
REVOKE ALL ON FUNCTION nexus_security_private.staff_pin_guard(text) FROM PUBLIC,anon,authenticated;

-- Preserve existing public signatures and all successful attendance operations.
DO $patch$
DECLARE f regprocedure; d text; a text; b text;
BEGIN
 FOR f,a,b IN SELECT * FROM (VALUES
 ('public.dtf_clock_in(text)'::regprocedure,'perform dtf_check_pin(p_pin);','if not nexus_security_private.staff_pin_guard(p_pin) then return null; end if;'),
 ('public.dtf_clock_out(text)'::regprocedure,'perform dtf_check_pin(p_pin);','if not nexus_security_private.staff_pin_guard(p_pin) then return null; end if;'),
 ('public.dtf_station_activate(text,text,text)'::regprocedure,'a:=public.dtf_clock_in(p_pin);','a:=public.dtf_clock_in(p_pin);'||chr(10)||' IF a.id IS NULL THEN RETURN jsonb_build_object(''ok'',false);END IF;'),
 ('public.dtf_pin_set(text,text)'::regprocedure,'select pin_hash into h from dtf_staff_pins where user_id = auth.uid();'||chr(10)||'  if h is not null and (p_old is null or crypt(p_old, h) <> h) then raise exception ''الرمز القديم غير صحيح''; end if;','perform pg_advisory_xact_lock(hashtextextended(''staff-pin:''||auth.uid()::text,0));'||chr(10)||'  select pin_hash into h from dtf_staff_pins where user_id = auth.uid();'||chr(10)||'  if h is not null and not nexus_security_private.staff_pin_guard(p_old) then return; end if;'),
 ('public.dtf_pin_reset(uuid)'::regprocedure,'delete from dtf_staff_pins where user_id = p_user;','perform pg_advisory_xact_lock(hashtextextended(''staff-pin:''||p_user::text,0));'||chr(10)||'  delete from dtf_staff_pins where user_id = p_user;'||chr(10)||'  delete from nexus_security_private.staff_pin_attempts where user_id=p_user;'),
 ('nexus_security_private.sample()'::regprocedure,' DELETE FROM nexus_security_private.alerts WHERE bucket<ts-interval ''30 days'';',' DELETE FROM nexus_security_private.staff_pin_attempts WHERE window_start<ts-interval ''24 hours'';'||chr(10)||' DELETE FROM nexus_security_private.alerts WHERE bucket<ts-interval ''30 days'';')
 ) AS v(f,a,b) LOOP
  SELECT pg_get_functiondef(f) INTO d;
  IF strpos(d,b)>0 THEN CONTINUE;END IF;
  IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'Unexpected definition for %',f; END IF;
  EXECUTE replace(d,a,b);
 END LOOP;
END $patch$;

-- Validate threshold, lock expiry, reset and private grants using a synthetic account key only.
-- All test rows and alert writes are rolled back in this subtransaction.
DO $verify$
DECLARE u uuid:=gen_random_uuid(); h text:=extensions.crypt('7319',extensions.gen_salt('bf')); n int;
BEGIN
 IF has_table_privilege('authenticated','nexus_security_private.staff_pin_attempts','SELECT')
 OR has_table_privilege('anon','nexus_security_private.staff_pin_attempts','SELECT')
 OR has_function_privilege('authenticated','nexus_security_private.staff_pin_verify(uuid,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','nexus_security_private.staff_pin_guard(text)','EXECUTE')
 THEN RAISE EXCEPTION 'Invalid PIN grants'; END IF;
 BEGIN
  FOR i IN 1..4 LOOP
   IF nexus_security_private.staff_pin_verify(u,'9999',h)<>400 THEN RAISE EXCEPTION 'Wrong PIN accepted';END IF;
  END LOOP;
  IF nexus_security_private.staff_pin_verify(u,'9999',h)<>429 THEN RAISE EXCEPTION 'Limit missing';END IF;
  IF nexus_security_private.staff_pin_verify(u,'7319',h)<>429 THEN RAISE EXCEPTION 'Locked PIN accepted';END IF;
  SELECT failures INTO n FROM nexus_security_private.staff_pin_attempts WHERE user_id=u;
  IF n<>5 THEN RAISE EXCEPTION 'Wrong failure count';END IF;
  UPDATE nexus_security_private.staff_pin_attempts SET window_start=clock_timestamp()-interval '16 minutes' WHERE user_id=u;
  IF nexus_security_private.staff_pin_verify(u,'7319',h)<>200 THEN RAISE EXCEPTION 'Expiry failed';END IF;
  IF EXISTS(SELECT 1 FROM nexus_security_private.staff_pin_attempts WHERE user_id=u) THEN RAISE EXCEPTION 'Success did not reset';END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='Rollback synthetic PIN test';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $verify$;

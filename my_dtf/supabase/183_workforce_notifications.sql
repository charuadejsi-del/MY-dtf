-- Workforce notifications: recipient-specific, event-driven; no payroll or attendance changes.
CREATE OR REPLACE FUNCTION nexus_push_private.personal_event(u uuid, a text, k text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare t text;
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and ((a='client' and p.role='client') or (a='pro' and p.role in ('manager','designer','printer','counter','courier','presser')))) then return; end if;
 insert into public.dtf_personal_push_events(user_id,app,kind) values(u,a,k);
 if not exists(select 1 from public.dtf_personal_push_devices d where d.user_id=u and d.app=a and d.updated_at>now()-interval '30 days') then return; end if;
 t:=gen_random_uuid()::text||gen_random_uuid()::text;
 insert into nexus_push_private.personal_tickets values(t,u,a,clock_timestamp()+interval '90 seconds');
 perform net.http_post(url:='https://rgvstogngayhbyvijrbd.supabase.co/functions/v1/dtf-personal-push',
 headers:=jsonb_build_object('Content-Type','application/json','x-nexus-dispatch',t),body:='{}'::jsonb,timeout_milliseconds:=10000);
end $function$;
ALTER POLICY own_personal_device ON public.dtf_personal_push_devices
 USING (user_id=(SELECT auth.uid()) AND ((app='client' AND (SELECT public.dtf_my_role())='client') OR (app='pro' AND (SELECT public.dtf_my_role()) IN ('manager','designer','printer','counter','courier','presser'))))
 WITH CHECK (user_id=(SELECT auth.uid()) AND ((app='client' AND (SELECT public.dtf_my_role())='client') OR (app='pro' AND (SELECT public.dtf_my_role()) IN ('manager','designer','printer','counter','courier','presser'))));
ALTER POLICY own_personal_events ON public.dtf_personal_push_events
 USING (user_id=(SELECT auth.uid()) AND ((app='client' AND (SELECT public.dtf_my_role())='client') OR (app='pro' AND (SELECT public.dtf_my_role()) IN ('manager','designer','printer','counter','courier','presser'))));

CREATE FUNCTION nexus_payroll_private.workforce_notice_worker(w uuid,t text,b text,k text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.dtf_profiles WHERE id=w AND active AND role::text IN ('manager','designer','printer','counter','courier','presser')) THEN RETURN; END IF;
 INSERT INTO public.dtf_notifications(user_id,title,body) VALUES(w,t,b);
 IF k IS NOT NULL THEN
  BEGIN PERFORM nexus_push_private.personal_event(w,'pro',k);
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Workforce push unavailable; inbox notice retained'; END;
 END IF;
END $f$;
REVOKE ALL ON FUNCTION nexus_payroll_private.workforce_notice_worker(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION nexus_payroll_private.workforce_notice_admin(t text,b text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
BEGIN
 INSERT INTO public.dtf_notifications(user_id,title,body)
 SELECT id,t,b FROM public.dtf_profiles WHERE active AND role::text='admin' AND id IS DISTINCT FROM auth.uid();
 IF FOUND THEN
  -- Reuse the current authenticated admin wake scope; no production or PrintExp reads.
  BEGIN PERFORM nexus_push_private.enqueue_wake('chat');
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Workforce admin push unavailable; inbox notice retained'; END;
 END IF;
END $f$;
REVOKE ALL ON FUNCTION nexus_payroll_private.workforce_notice_admin(text,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION nexus_payroll_private.workforce_notice_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE title text; k text;
BEGIN
 IF TG_OP='UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='discipline_events' THEN
  IF TG_OP='INSERT' THEN
   title:=CASE NEW.kind WHEN 'reward' THEN 'تم تسجيل مكافأة لك' ELSE 'تم تسجيل مخالفة عليك' END;
   k:=CASE NEW.kind WHEN 'reward' THEN 'discipline_reward_new' ELSE 'discipline_penalty_new' END;
   PERFORM nexus_payroll_private.workforce_notice_worker(NEW.worker_id,title,'راجع مساحتي المهنية للاطلاع على السبب والمدة وحالة الاعتماد.',k);
   IF EXISTS(SELECT 1 FROM public.dtf_profiles WHERE id=NEW.actor AND role::text='manager') THEN
    PERFORM nexus_payroll_private.workforce_notice_admin('عملية انضباط جديدة','سجل المسيّر عملية تحتاج إلى مراجعة الإدارة.');
   END IF;
  ELSE
   title:=CASE NEW.status WHEN 'approved' THEN CASE NEW.kind WHEN 'reward' THEN 'تم اعتماد مكافأتك' ELSE 'تم اعتماد المخالفة المسجلة' END WHEN 'rejected' THEN 'تم رفض عملية الانضباط' WHEN 'cancelled' THEN 'تم إلغاء عملية الانضباط' ELSE NULL END;
   k:=CASE NEW.status WHEN 'approved' THEN CASE NEW.kind WHEN 'reward' THEN 'discipline_reward_approved' ELSE 'discipline_penalty_approved' END WHEN 'rejected' THEN 'discipline_rejected' WHEN 'cancelled' THEN 'discipline_cancelled' ELSE NULL END;
   IF title IS NOT NULL THEN PERFORM nexus_payroll_private.workforce_notice_worker(NEW.worker_id,title,'راجع مساحتي المهنية للاطلاع على القرار.',k); END IF;
  END IF;
 ELSIF TG_TABLE_NAME='workforce_requests' THEN
  IF TG_OP='INSERT' THEN
   PERFORM nexus_payroll_private.workforce_notice_admin(CASE NEW.kind WHEN 'advance' THEN 'طلب تسبيق من عامل' ELSE 'طلب مراجعة من عامل' END,'وصل طلب جديد. افتح المكافآت والانضباط في CHRONOS.');
  ELSE
   title:=CASE NEW.status WHEN 'approved' THEN 'تم قبول طلب التسبيق' WHEN 'rejected' THEN CASE NEW.kind WHEN 'advance' THEN 'تم رفض طلب التسبيق' ELSE 'تم رفض طلب المراجعة' END WHEN 'resolved' THEN 'تمت معالجة طلب المراجعة' ELSE NULL END;
   k:=CASE NEW.status WHEN 'approved' THEN 'workforce_advance_approved' WHEN 'rejected' THEN CASE NEW.kind WHEN 'advance' THEN 'workforce_advance_rejected' ELSE 'workforce_review_rejected' END WHEN 'resolved' THEN 'workforce_review_resolved' ELSE NULL END;
   -- Actual payment already emits the existing payroll notification from advances; no duplicate.
   IF title IS NOT NULL THEN PERFORM nexus_payroll_private.workforce_notice_worker(NEW.worker_id,title,'راجع مساحتي المهنية للاطلاع على القرار.',k); END IF;
  END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION nexus_payroll_private.workforce_notice_event() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER workforce_request_notice AFTER INSERT OR UPDATE OF status ON nexus_payroll_private.workforce_requests FOR EACH ROW EXECUTE FUNCTION nexus_payroll_private.workforce_notice_event();
CREATE TRIGGER discipline_event_notice AFTER INSERT OR UPDATE OF status ON nexus_payroll_private.discipline_events FOR EACH ROW EXECUTE FUNCTION nexus_payroll_private.workforce_notice_event();

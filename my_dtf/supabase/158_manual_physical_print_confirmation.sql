-- Manual physical print confirmation, preserves metered production and stock.
CREATE TABLE nexus_quality_private.manual_completion_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES public.dtf_orders(id),
 actor_id uuid NOT NULL,
 at timestamptz NOT NULL DEFAULT now(),
 transaction_id bigint NOT NULL,
 target_m numeric NOT NULL,
 accepted_m numeric NOT NULL,
 reason text NOT NULL CHECK(length(reason) BETWEEN 3 AND 450)
);
ALTER TABLE nexus_quality_private.manual_completion_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nexus_quality_private.manual_completion_audit FROM PUBLIC, anon, authenticated;
CREATE INDEX manual_completion_audit_order_idx ON nexus_quality_private.manual_completion_audit(order_id,transaction_id);
CREATE OR REPLACE FUNCTION nexus_quality_private.guard_production_finish()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE pr jsonb;
BEGIN
 IF old.status in ('ready_to_print','printing') AND new.status in ('printed','ready_pickup','shipped','delivered') THEN
  pr:=nexus_quality_private.production_progress(old.id);
  IF coalesce((pr->>'enabled')::boolean,false) AND NOT coalesce((pr->>'ready')::boolean,false) THEN
   IF NOT (old.status='printing' AND EXISTS(
     SELECT 1 FROM nexus_quality_private.manual_completion_audit a WHERE a.order_id=old.id
       AND a.transaction_id=pg_catalog.txid_current() AND a.actor_id=auth.uid()
   )) THEN
    RAISE EXCEPTION 'الطلبية لم تكتمل — يجب إكمال الأمتار الصالحة وتقييم الطبعات أولاً';
   END IF;
  END IF;
 END IF;
 RETURN new;
END $function$;
CREATE OR REPLACE FUNCTION public.dtf_confirm_physical_print(p_order uuid, p_confirmed boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE o public.dtf_orders; pr jsonb; mid uuid; actor uuid:=auth.uid(); r text:=public.dtf_my_role()::text;
BEGIN
 IF actor IS NULL OR r IS NULL OR r NOT IN ('admin','manager','printer') OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'غير مسموح أو لم تؤكد اكتمال الطباعة فعلياً'; END IF;
 PERFORM public.dtf_require_shift();
 SELECT * INTO o FROM public.dtf_orders WHERE id=p_order AND (printer_id=actor OR public.dtf_is_staff_admin()) FOR UPDATE;
 IF NOT FOUND OR o.status<>'printing' OR o.order_type<>'print' OR o.machine_id IS NULL THEN RAISE EXCEPTION 'هذه الطلبية ليست في الطباعة باسمك'; END IF;
 IF r='printer' THEN
  IF o.printer_id IS DISTINCT FROM actor THEN RAISE EXCEPTION 'هذه الطلبية ليست باسمك'; END IF;
  PERFORM public.dtf_industrial_require_machine(o.machine_id);
 END IF;
 pr:=nexus_quality_private.production_progress(p_order);
 IF NOT coalesce((pr->>'enabled')::boolean,false) OR coalesce((pr->>'ready')::boolean,false) OR coalesce((pr->>'remaining_m')::numeric,0)<=0 THEN RAISE EXCEPTION 'استعمل زر انتهاء الطباعة العادي'; END IF;
 IF coalesce((pr->>'pending')::integer,0)<>0 OR EXISTS(SELECT 1 FROM nexus_quality_private.recovery_state(p_order) z WHERE NOT z.ready) THEN RAISE EXCEPTION 'أكمل تقييم الطبعات والاسترجاع أولاً'; END IF;
 IF EXISTS(SELECT 1 FROM nexus_quality_private.recovery_jobs j WHERE j.order_id=p_order) AND NOT nexus_quality_private.order_ready(p_order) THEN RAISE EXCEPTION 'الاسترجاع غير مكتمل'; END IF;
 INSERT INTO nexus_quality_private.manual_completion_audit(order_id,actor_id,transaction_id,target_m,accepted_m,reason)
 VALUES(p_order,actor,pg_catalog.txid_current(),(pr->>'target_m')::numeric,(pr->>'accepted_m')::numeric,'تأكيد ميداني: كل الملفات مطبوعة فعلياً رغم فرق قراءة الماكينة');
 UPDATE public.dtf_orders SET print_finished_at=now(),status=CASE WHEN delivery_mode='pickup' THEN 'ready_pickup'::public.dtf_order_status ELSE 'printed'::public.dtf_order_status END
 WHERE id=p_order AND status='printing' RETURNING machine_id INTO mid;
 IF NOT FOUND THEN RAISE EXCEPTION 'تغيرت حالة الطلبية'; END IF;
 UPDATE public.dtf_orders SET slip_due_at=coalesce(slip_due_at,now()),slip_machine_id=coalesce(slip_machine_id,mid)
 WHERE id=p_order AND status IN ('printed','ready_pickup') AND slip_printed_at IS NULL AND mid IS NOT NULL;
 INSERT INTO public.dtf_order_events(order_id,actor_id,from_status,to_status,note)
 SELECT id,actor,'printing',status,'إنهاء يدوي مؤكد — فرق القراءة: '||round((pr->>'remaining_m')::numeric,3)||' م؛ الأمتار والمخزون دون تغيير' FROM public.dtf_orders WHERE id=p_order;
 IF mid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.dtf_orders WHERE machine_id=mid AND status='printing') THEN
  UPDATE public.dtf_machines SET status='idle',status_since=now() WHERE id=mid AND status='running';
  IF FOUND THEN INSERT INTO public.dtf_machine_events(machine_id,kind,from_status,to_status,actor_id) VALUES(mid,'status','running','idle',actor); END IF;
 END IF;
END $function$;
REVOKE ALL ON FUNCTION public.dtf_confirm_physical_print(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_confirm_physical_print(uuid,boolean) TO authenticated;

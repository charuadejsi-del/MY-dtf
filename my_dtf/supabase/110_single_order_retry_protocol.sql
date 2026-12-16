-- Additive, backwards-compatible single-order retry protocol. Existing orders unchanged.
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE TABLE IF NOT EXISTS nexus_group_private.single_order_requests (
 client_id uuid NOT NULL, request_id uuid NOT NULL,
 order_id uuid NOT NULL UNIQUE REFERENCES public.dtf_orders(id) ON DELETE CASCADE,
 payload jsonb NOT NULL, slots uuid[] NOT NULL, submitted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(client_id,request_id)
);
ALTER TABLE nexus_group_private.single_order_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nexus_group_private.single_order_requests FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION nexus_group_private.is_draft(p_order uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 select exists(select 1 from nexus_group_private.members m join nexus_group_private.groups g on g.id=m.group_id where m.order_id=p_order and g.state='draft')
 or exists(select 1 from nexus_group_private.single_order_requests s where s.order_id=p_order and s.submitted_at is null)
$$;
CREATE OR REPLACE FUNCTION nexus_group_private.single_order_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM nexus_group_private.single_order_requests s WHERE s.order_id=OLD.id AND s.submitted_at IS NULL)
 AND NEW.status NOT IN ('cancelled','rejected')
 AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.designer_id IS DISTINCT FROM OLD.designer_id OR NEW.printer_id IS DISTINCT FROM OLD.printer_id OR NEW.needs_confirmation IS DISTINCT FROM OLD.needs_confirmation)
 THEN RAISE EXCEPTION 'انتظر اكتمال جميع ملفات الطلبية' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION nexus_group_private.single_order_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zz_single_order_draft_guard BEFORE UPDATE ON public.dtf_orders FOR EACH ROW EXECUTE FUNCTION nexus_group_private.single_order_guard();
CREATE OR REPLACE FUNCTION public.dtf_create_order_v2(p_request uuid,p_estimated_length_cm numeric,p_delivery_mode public.dtf_delivery_mode,p_delivery_fee numeric,p_ship_name text,p_ship_phone text,p_ship_wilaya text,p_ship_commune text,p_ship_address text,p_note text,p_kind text,p_service text,p_files jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=auth.uid(); req nexus_group_private.single_order_requests; o public.dtf_orders; payload jsonb; ids uuid[]; f jsonb; count_files int;
BEGIN
 IF u IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'client' THEN RAISE EXCEPTION 'Compte client requis' USING ERRCODE='42501';END IF;
 IF p_request IS NULL OR jsonb_typeof(p_files) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid request';END IF;
 count_files:=jsonb_array_length(p_files);
 IF count_files NOT BETWEEN 1 AND 500 OR p_estimated_length_cm IS NULL OR p_estimated_length_cm<=0 OR p_estimated_length_cm::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid order';END IF;
 FOR f IN SELECT value FROM jsonb_array_elements(p_files) LOOP
   IF jsonb_typeof(f) IS DISTINCT FROM 'object' OR nullif(f->>'name','') IS NULL OR length(f->>'name')>1024 OR coalesce((f->>'size')::bigint,0) NOT BETWEEN 1 AND 2147483648 OR coalesce((f->>'w')::numeric,0)<=0 OR coalesce((f->>'h')::numeric,0)<=0 OR coalesce((f->>'q')::integer,0)<=0 OR (f->>'w') IN ('NaN','Infinity','-Infinity') OR (f->>'h') IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid file manifest';END IF;
 END LOOP;
 payload:=jsonb_build_object('length',p_estimated_length_cm,'mode',p_delivery_mode,'name',p_ship_name,'phone',p_ship_phone,'wilaya',p_ship_wilaya,'commune',p_ship_commune,'address',p_ship_address,'note',p_note,'kind',p_kind,'service',p_service,'files',p_files);
 PERFORM pg_advisory_xact_lock(hashtextextended(u::text||':'||p_request::text,0));
 SELECT * INTO req FROM nexus_group_private.single_order_requests s WHERE s.client_id=u AND s.request_id=p_request;
 IF FOUND THEN
   IF req.payload IS DISTINCT FROM payload THEN RAISE EXCEPTION 'محتوى الطلبية تغيّر — راجع المحاولة السابقة';END IF;
   SELECT * INTO o FROM public.dtf_orders WHERE id=req.order_id AND client_id=u;
   IF o.id IS NULL OR o.status IN ('cancelled','rejected') THEN RAISE EXCEPTION 'الطلبية غير متاحة';END IF;
 ELSE
   o:=public.dtf_create_order(p_estimated_length_cm,p_delivery_mode,p_delivery_fee,p_ship_name,p_ship_phone,p_ship_wilaya,p_ship_commune,p_ship_address,p_note,p_kind,p_service);
   SELECT array_agg(gen_random_uuid()) INTO ids FROM generate_series(1,count_files);
   INSERT INTO nexus_group_private.single_order_requests(client_id,request_id,order_id,payload,slots) VALUES(u,p_request,o.id,payload,ids) RETURNING * INTO req;
 END IF;
 RETURN jsonb_build_object('order',to_jsonb(o),'submitted',req.submitted_at IS NOT NULL,'slots',to_jsonb(req.slots),'uploaded',coalesce((SELECT jsonb_agg(i.id) FROM public.dtf_order_images i WHERE i.order_id=o.id AND i.id=ANY(req.slots)),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.dtf_create_order_v2(uuid,numeric,public.dtf_delivery_mode,numeric,text,text,text,text,text,text,text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_create_order_v2(uuid,numeric,public.dtf_delivery_mode,numeric,text,text,text,text,text,text,text,text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.dtf_submit_order_v2(p_order uuid,p_request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=auth.uid(); req nexus_group_private.single_order_requests; o public.dtf_orders;
BEGIN
 IF u IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'client' THEN RAISE EXCEPTION 'Compte client requis' USING ERRCODE='42501';END IF;
 SELECT * INTO req FROM nexus_group_private.single_order_requests WHERE client_id=u AND request_id=p_request AND order_id=p_order FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'الطلبية غير موجودة' USING ERRCODE='42501';END IF;
 IF req.submitted_at IS NOT NULL THEN RETURN;END IF;
 SELECT * INTO o FROM public.dtf_orders WHERE id=p_order AND client_id=u FOR UPDATE;
 IF o.id IS NULL OR o.status<>'new' THEN RAISE EXCEPTION 'الطلبية غير متاحة';END IF;
 IF (SELECT count(*) FROM public.dtf_order_images i WHERE i.order_id=p_order)<>cardinality(req.slots)
 OR EXISTS(SELECT 1 FROM unnest(req.slots) WITH ORDINALITY s(id,pos) LEFT JOIN public.dtf_order_images i ON i.id=s.id AND i.order_id=p_order WHERE i.id IS NULL OR i.file_name IS DISTINCT FROM req.payload->'files'->(s.pos::int-1)->>'name' OR i.file_size IS DISTINCT FROM (req.payload->'files'->(s.pos::int-1)->>'size')::bigint OR i.width_cm IS DISTINCT FROM (req.payload->'files'->(s.pos::int-1)->>'w')::numeric OR i.height_cm IS DISTINCT FROM (req.payload->'files'->(s.pos::int-1)->>'h')::numeric OR i.quantity IS DISTINCT FROM (req.payload->'files'->(s.pos::int-1)->>'q')::integer)
 THEN RAISE EXCEPTION 'لم يكتمل رفع جميع الملفات أو تغيرت مقاساتها';END IF;
 UPDATE nexus_group_private.single_order_requests SET submitted_at=now() WHERE order_id=p_order;
 PERFORM public.dtf_submit_order(p_order);
END $$;
REVOKE ALL ON FUNCTION public.dtf_submit_order_v2(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_submit_order_v2(uuid,uuid) TO authenticated;
-- Cover the actual client list queries, without replacing existing indexes.
CREATE INDEX IF NOT EXISTS dtf_orders_client_created_idx ON public.dtf_orders(client_id,created_at DESC);
CREATE INDEX IF NOT EXISTS dtf_notifications_user_created_idx ON public.dtf_notifications(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS dtf_print_runs_pending_end_idx ON public.dtf_print_runs(ended_at) WHERE source IN ('printexp','printermanager') AND outcome IN ('cancelled','failed') AND ended_at IS NOT NULL AND NOT coalesce(needs_review,true) AND reported_m>0 AND integrity_dismissed_at IS NULL AND integrity_superseded_by IS NULL;
NOTIFY pgrst,'reload schema';

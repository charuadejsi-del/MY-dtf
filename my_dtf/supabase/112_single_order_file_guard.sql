-- Serialize attachment registration and finalization per protected order.
SET LOCAL lock_timeout='3s';
CREATE OR REPLACE FUNCTION nexus_group_private.single_order_file_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE req nexus_group_private.single_order_requests; pos int; f jsonb;
BEGIN
 SELECT * INTO req FROM nexus_group_private.single_order_requests WHERE order_id=NEW.order_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW;END IF;
 IF req.submitted_at IS NOT NULL THEN RAISE EXCEPTION 'تم تأكيد الطلبية مسبقاً' USING ERRCODE='55000';END IF;
 pos:=array_position(req.slots,NEW.id);
 IF pos IS NULL THEN RAISE EXCEPTION 'ملف غير مسجل في الطلبية' USING ERRCODE='23514';END IF;
 f:=req.payload->'files'->(pos-1);
 IF NEW.file_name IS DISTINCT FROM f->>'name' OR NEW.file_size IS DISTINCT FROM (f->>'size')::bigint OR NEW.width_cm IS DISTINCT FROM (f->>'w')::numeric OR NEW.height_cm IS DISTINCT FROM (f->>'h')::numeric OR NEW.quantity IS DISTINCT FROM (f->>'q')::integer OR NEW.storage NOT IN ('r2','supabase') OR NOT starts_with(NEW.storage_path,req.client_id::text||'/'||req.order_id::text||'/') THEN
  RAISE EXCEPTION 'بيانات الملف لا تطابق الطلبية' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION nexus_group_private.single_order_file_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER aa_single_order_file_guard BEFORE INSERT ON public.dtf_order_images FOR EACH ROW EXECUTE FUNCTION nexus_group_private.single_order_file_guard();
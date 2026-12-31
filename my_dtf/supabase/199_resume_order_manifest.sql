-- Read-only recovery manifest. The original submit RPC remains the sole finalization path.
CREATE OR REPLACE FUNCTION public.dtf_resume_order_manifest(p_order uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid:=auth.uid(); r nexus_group_private.single_order_requests; o public.dtf_orders;
BEGIN
 IF u IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'client' THEN
  RAISE EXCEPTION 'Compte client requis' USING ERRCODE='42501';
 END IF;
 SELECT * INTO o FROM public.dtf_orders WHERE id=p_order AND client_id=u AND status='new' AND order_source='app' AND order_type='print';
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO r FROM nexus_group_private.single_order_requests WHERE order_id=p_order AND client_id=u AND submitted_at IS NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('order_id',o.id,'request_id',r.request_id,'kind',o.order_kind,
 'files',(SELECT jsonb_agg(jsonb_build_object('slot',s.id,'name',f->>'name','size',(f->>'size')::bigint,'w',(f->>'w')::numeric,'h',(f->>'h')::numeric,'q',(f->>'q')::integer,
 'uploaded',EXISTS(SELECT 1 FROM public.dtf_order_images i WHERE i.order_id=o.id AND i.id=s.id)) ORDER BY s.pos)
 FROM unnest(r.slots) WITH ORDINALITY s(id,pos) CROSS JOIN LATERAL (SELECT r.payload->'files'->(s.pos::int-1) f) x),
 'duplicate_codes',coalesce((SELECT jsonb_agg(d.code ORDER BY d.code) FROM nexus_group_private.single_order_requests other JOIN public.dtf_orders d ON d.id=other.order_id
 WHERE other.client_id=u AND other.order_id<>o.id AND other.submitted_at IS NULL AND d.status='new' AND d.service_id=o.service_id AND other.payload->'files'=r.payload->'files'),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.dtf_resume_order_manifest(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_resume_order_manifest(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';

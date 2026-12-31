-- À exécuter après la migration 197. Se termine toujours par une erreur volontaire : rien n'est conservé.
DO $t$
DECLARE adm uuid; cli uuid; oth uuid; p uuid; sid uuid; sid2 uuid; r jsonb; r2 jsonb; dr uuid; n int; b jsonb; rq uuid:=gen_random_uuid(); note text; svc text; x jsonb;
BEGIN
 SELECT id INTO adm FROM public.dtf_profiles WHERE role='admin' AND active AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=dtf_profiles.id) ORDER BY id LIMIT 1;
 SELECT u.id INTO cli FROM auth.users u WHERE email_confirmed_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.dtf_profiles d WHERE d.id=u.id AND d.role<>'client') ORDER BY u.id LIMIT 1;
 SELECT u.id INTO oth FROM auth.users u WHERE email_confirmed_at IS NOT NULL AND u.id<>cli AND NOT EXISTS(SELECT 1 FROM public.dtf_profiles d WHERE d.id=u.id AND d.role<>'client') ORDER BY u.id LIMIT 1;
 SELECT s.id INTO svc FROM public.dtf_services s WHERE s.active AND EXISTS(SELECT 1 FROM public.dtf_machines m WHERE m.active AND m.service_id=s.id) ORDER BY s.id LIMIT 1;
 ASSERT adm IS NOT NULL AND cli IS NOT NULL AND oth IS NOT NULL AND svc IS NOT NULL,'comptes requis';
 INSERT INTO public.authentic_products(sku,title,sale_price,box_cost,mounting_price,pressing_price,meters_per_unit,colors,sizes,created_by) VALUES('T-197','Coffret 197',50,5,7,3,0.2,'{Rouge}','{31x23}',adm) RETURNING id INTO p;
 -- Client de la boutique
 PERFORM set_config('request.jwt.claims',json_build_object('sub',cli,'role','authenticated')::text,true); EXECUTE 'SET LOCAL ROLE authenticated';
 r:=public.authentic_shop_checkout(jsonb_build_array(jsonb_build_object('product_id',p,'quantity',100,'color','Rouge','size','31x23','note','Leïla','unit_price',50),jsonb_build_object('product_id',p,'quantity',1)),'Client Final','0550999888','',rq);
 ASSERT (r->>'total')::numeric=5050 AND jsonb_array_length(r->'orders')=1,'vente unique multi-articles';
 ASSERT r=public.authentic_shop_checkout('[{"product_id":"x"}]','Client Final','0550999888','',rq),'idempotence boutique';
 BEGIN PERFORM public.authentic_shop_checkout(jsonb_build_array(jsonb_build_object('product_id',p,'quantity',1,'color','Violet')),'Client Final','0550999888','',gen_random_uuid()); ASSERT false,'option inventée'; EXCEPTION WHEN sqlstate '22023' THEN NULL; END;
 BEGIN PERFORM public.authentic_admin_board(); ASSERT false,'client dans l’espace AUTHENTIC'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM public.authentic_sales; ASSERT false,'table lisible'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 sid:=(r->'orders'->0->>'id')::uuid;
 SELECT count(*) INTO n FROM public.authentic_shop_my_orders(); ASSERT n>=2,'historique';
 PERFORM set_config('request.jwt.claims',json_build_object('sub',oth,'role','authenticated')::text,true);
 SELECT count(*) INTO n FROM public.authentic_shop_my_orders() m WHERE m.sale_id=sid; ASSERT n=0,'isolation';
 -- Administrateur
 PERFORM set_config('request.jwt.claims',json_build_object('sub',adm,'role','authenticated')::text,true);
 BEGIN PERFORM public.authentic_payment_add(sid,10,'cash','',gen_random_uuid()); ASSERT false,'paiement avant confirmation'; EXCEPTION WHEN sqlstate '22023' THEN NULL; END;
 PERFORM public.authentic_sale_confirm(sid,75,now()+interval '3 days');
 BEGIN PERFORM public.authentic_sale_transfer(sid,gen_random_uuid(),svc,false); ASSERT false,'liaison éteinte ignorée'; EXCEPTION WHEN sqlstate '22023' THEN NULL; END;
 PERFORM public.authentic_settings_save(true,75,svc,'0799000197');
 b:=public.authentic_admin_board();
 EXECUTE 'RESET ROLE';
 INSERT INTO public.dtf_manual_drafts(created_by,client_id) VALUES(adm,(b->'settings'->>'client_id')::uuid) RETURNING id INTO dr;
 IF to_regclass('public.dtf_manual_files') IS NOT NULL THEN EXECUTE 'INSERT INTO public.dtf_manual_files(key,draft_id,file_name,file_size) VALUES($1,$2,''t.pdf'',1)' USING adm||'/'||dr||'/t.pdf',dr; END IF;
 EXECUTE 'SET LOCAL ROLE authenticated';
 r:=public.authentic_sale_transfer(sid,dr,svc,false); r2:=public.authentic_sale_transfer(sid,dr,svc,false);
 ASSERT r=r2 AND r->>'code' IS NOT NULL,'transfert idempotent';
 b:=(SELECT e FROM jsonb_array_elements(public.authentic_admin_board()->'sales') e WHERE e->>'id'=sid::text);
 ASSERT (b->'dtf'->>'total')::numeric=3030 AND (b->>'workshop_total')::numeric=3030,'part atelier '||(b->'dtf')::text;
 ASSERT b->>'live_stage'='in_production','étape atelier';
 EXECUTE 'RESET ROLE';
 SELECT to_jsonb(o) INTO x FROM public.dtf_orders o WHERE o.id=dr;
 ASSERT x::text NOT LIKE '%Client Final%' AND x::text NOT LIKE '%0550999888%' AND x::text NOT LIKE '%5050%' AND x->>'client_note' LIKE '%Leïla%','fuite vers l’atelier';
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM public.authentic_payment_add(sid,2000,'cash','acompte',rq); PERFORM public.authentic_payment_add(sid,2000,'cash','acompte',rq);
 b:=(SELECT e FROM jsonb_array_elements(public.authentic_admin_board()->'sales') e WHERE e->>'id'=sid::text); ASSERT jsonb_array_length(b->'payments')=1,'paiement doublé';
 BEGIN PERFORM public.authentic_payment_add(sid,3051,'cash','',gen_random_uuid()); ASSERT false,'trop-perçu'; EXCEPTION WHEN sqlstate '22023' THEN NULL; END;
 BEGIN PERFORM public.authentic_sale_cancel(sid,'x'); ASSERT false,'annulation avec paiement'; EXCEPTION WHEN sqlstate '22023' THEN NULL; END;
 PERFORM public.authentic_payment_void((b->'payments'->0->>'id')::uuid,'erreur de saisie');
 PERFORM public.authentic_sale_cancel(sid,'test');
 b:=(SELECT e FROM jsonb_array_elements(public.authentic_admin_board()->'sales') e WHERE e->>'id'=sid::text); ASSERT b->>'live_stage'='cancelled' AND b->'dtf'->>'status'='cancelled','annulation atelier';
 -- Vente au comptoir, liaison éteinte : étapes manuelles et dette
 PERFORM public.authentic_settings_save(false,75,svc,NULL);
 sid2:=public.authentic_sale_create(gen_random_uuid(),'Client Direct','','',NULL,jsonb_build_array(jsonb_build_object('product_id',p,'quantity',10,'unit_price',60)));
 PERFORM public.authentic_sale_confirm(sid2,75,NULL); PERFORM public.authentic_sale_stage(sid2,'in_production'); PERFORM public.authentic_sale_stage(sid2,'ready');
 BEGIN PERFORM public.authentic_sale_stage(sid2,'delivered'); ASSERT false,'remise sans paiement'; EXCEPTION WHEN sqlstate '22023' THEN NULL; END;
 PERFORM public.authentic_sale_stage(sid2,'delivered',true);
 BEGIN UPDATE public.authentic_orders SET sale_total=1 WHERE sale_id=sid2; ASSERT false,'ligne modifiable'; EXCEPTION WHEN check_violation THEN NULL; END;
 EXECUTE 'RESET ROLE'; EXECUTE 'SET LOCAL ROLE anon';
 BEGIN PERFORM public.authentic_admin_board(); ASSERT false,'anonyme'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 SELECT count(*) INTO n FROM public.authentic_shop_catalog() c WHERE c.colors='{Rouge}'; ASSERT n>=1,'catalogue';
 EXECUTE 'RESET ROLE';
 RAISE EXCEPTION 'TESTS_197_OK_ROLLBACK';
END $t$;

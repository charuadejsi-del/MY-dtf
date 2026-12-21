-- À exécuter APRÈS la migration 196, dans une transaction toujours annulée (ROLLBACK).
-- Utilise deux comptes confirmés existants sans rien conserver.
DO $t$
DECLARE a uuid; b uuid; p uuid; r jsonb; r2 jsonb; tok uuid:=gen_random_uuid(); n int; msg text;
BEGIN
 SELECT id INTO a FROM auth.users u WHERE email_confirmed_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.dtf_profiles d WHERE d.id=u.id AND d.role='admin') ORDER BY id LIMIT 1;
 SELECT id INTO b FROM auth.users u WHERE email_confirmed_at IS NOT NULL AND id<>a AND NOT EXISTS(SELECT 1 FROM public.dtf_profiles d WHERE d.id=u.id AND d.role='admin') ORDER BY id LIMIT 1;
 ASSERT a IS NOT NULL AND b IS NOT NULL,'deux comptes requis';
 INSERT INTO public.authentic_products(sku,title,sale_price,box_cost,created_by) VALUES('TEST-196','Test 196',1500,700,a) RETURNING id INTO p;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 r:=public.authentic_shop_checkout(jsonb_build_array(jsonb_build_object('product_id',p,'quantity',3,'note','Prénom : Leïla','unit_price',1500)),'Client Test','0550000000','Général',tok);
 ASSERT (r->>'total')::numeric=4500,'total serveur';
 r2:=public.authentic_shop_checkout(jsonb_build_array(jsonb_build_object('product_id',p,'quantity',3)),'Client Test','0550000000','',tok);
 ASSERT r=r2,'idempotence';
 SELECT count(*) INTO n FROM public.authentic_shop_my_orders(); ASSERT n=1,'historique propriétaire';
 SELECT notes INTO msg FROM public.authentic_shop_my_orders(); ASSERT msg=E'Prénom : Leïla\nGénéral','notes';
 BEGIN r:=public.authentic_shop_checkout(jsonb_build_array(jsonb_build_object('product_id',p,'quantity',1,'unit_price',1)),'Client Test','0550000000','',gen_random_uuid()); ASSERT false,'prix falsifié accepté';
 EXCEPTION WHEN sqlstate '22023' THEN NULL; END;
 BEGIN r:=public.authentic_shop_checkout('[{"product_id":"x","quantity":1}]','Client Test','0550000000','',gen_random_uuid()); ASSERT false,'id invalide accepté';
 EXCEPTION WHEN sqlstate '22023' THEN NULL; END;
 SELECT count(*) INTO n FROM public.authentic_orders; ASSERT n=0,'lecture directe bloquée par RLS';
 PERFORM set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true);
 SELECT count(*) INTO n FROM public.authentic_shop_my_orders(); ASSERT n=0,'isolation entre clients';
 EXECUTE 'RESET ROLE'; EXECUTE 'SET LOCAL ROLE anon';
 BEGIN PERFORM * FROM public.authentic_shop_my_orders(); ASSERT false,'anon autorisé';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
 RAISE EXCEPTION 'TESTS_196_OK_ROLLBACK';
END $t$;

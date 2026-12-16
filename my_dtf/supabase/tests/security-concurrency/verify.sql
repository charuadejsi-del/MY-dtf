DO $$
BEGIN
 IF (SELECT count(*) FROM test_pin_results)<>100 OR (SELECT count(*) FROM test_pin_results WHERE status=400)<>4 OR (SELECT count(*) FROM test_pin_results WHERE status=429)<>96 THEN RAISE EXCEPTION 'Unexpected concurrent PIN outcome';END IF;
 IF (SELECT failures FROM nexus_security_private.staff_pin_attempts WHERE user_id='22222222-2222-4222-8222-222222222222')<>5 THEN RAISE EXCEPTION 'Wrong PIN counter'; END IF;
 IF (SELECT count(*) FROM nexus_security_private.alerts WHERE kind='pin_limit')<>1 THEN RAISE EXCEPTION 'Duplicate/missing PIN alert'; END IF;
 IF nexus_security_private.staff_pin_verify('22222222-2222-4222-8222-222222222222','7319',(SELECT hash FROM test_hash))<>429 THEN RAISE EXCEPTION 'Locked account accepted'; END IF;
 IF nexus_security_private.staff_pin_verify('33333333-3333-4333-8333-333333333333','7319',(SELECT hash FROM test_hash))<>200 THEN RAISE EXCEPTION 'Unrelated account blocked'; END IF;
 IF (SELECT count(*) FROM test_claim_results)<>100 OR (SELECT count(*) FROM test_claim_results WHERE success)<>1 OR (SELECT count(*) FROM public.dtf_order_events)<>1 THEN RAISE EXCEPTION 'Concurrent claim not exclusive'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.dtf_orders o JOIN public.dtf_machines m ON m.id=o.machine_id AND m.assigned_operator_id=o.printer_id WHERE o.id='11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Incorrect assigned machine'; END IF;
END $$;
SELECT '100 concurrent PIN attempts and 100 competing order claims passed (synthetic fixture)' AS result;

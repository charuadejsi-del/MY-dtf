-- debieb Discipline / workforce. Source attendance is never mutated.
CREATE TABLE nexus_payroll_private.discipline_reasons (
 code text PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('reward','penalty')), category text NOT NULL, label text NOT NULL, active boolean NOT NULL DEFAULT true
);
INSERT INTO nexus_payroll_private.discipline_reasons(code,kind,category,label) VALUES ('p01','penalty','الانضباط والالتزام بالوقت','مغادرة مكان العمل دون إذن مباشر من المسؤول'),
('p02','penalty','الانضباط والالتزام بالوقت','كثرة التوقف أثناء العمل (التدخين، الهاتف، الدوران بدون سبب)'),
('p03','penalty','الأداء والمسؤولية','عدم الالتزام بتعليمات المسؤول المباشر والجدال السلبي أثناء العمل'),
('p04','penalty','الأداء والمسؤولية','التقصير أو الإهمال المؤدي إلى خسائر مادية أو زمنية'),
('p05','penalty','الأداء والمسؤولية','رفض مهمة تدخل ضمن نطاق المنصب المتفق عليه'),
('p06','penalty','الأداء والمسؤولية','رفض مكان العمل المطلوب'),
('p07','penalty','السلوك المهني','عدم الاحترام بين العمال والإدارة'),
('p08','penalty','السلوك المهني','الكلام غير اللائق أو الشجار أو إثارة الفوضى'),
('p09','penalty','السلوك المهني','عدم الحفاظ على أسرار العمل وتسريب معلومات داخلية'),
('p10','penalty','السلوك المهني','التجمع ودخول أفراد لا ينتمون إلى الشركة دون إذن'),
('p11','penalty','السلوك المهني','التدخين في مكان العمل'),
('p12','penalty','المعدات والمواد','عدم الحفاظ على أدوات العمل والمعدات'),
('p13','penalty','المعدات والمواد','الإهمال أو الإتلاف المتعمد'),
('p14','penalty','المعدات والمواد','استعمال معدات الشركة لأغراض شخصية دون إذن'),
('p15','penalty','النظام والزي والنظافة','عدم الالتزام بالزي المهني إن وجد'),
('p16','penalty','النظام والزي والنظافة','عدم الحفاظ على نظافة مكان العمل وإخراج القمامة يومياً'),
('p17','penalty','النظام والزي والنظافة','عدم ترتيب المكان قبل المغادرة'),
('r01','reward','الانضباط','الالتزام والانضباط'),
('r02','reward','الأداء','جودة العمل الممتازة'),
('r03','reward','الأداء','إنجاز العمل بسرعة وجودة'),
('r04','reward','التعاون','مساعدة زملاء العمل'),
('r05','reward','المسؤولية','المبادرة وحل المشكلات'),
('r06','reward','المعدات','المحافظة على المعدات'),
('r07','reward','النظافة','النظافة والترتيب الممتاز'),
('r08','reward','الابتكار','فكرة تساهم في تطوير الورشة');
CREATE TABLE nexus_payroll_private.discipline_events (
 id uuid PRIMARY KEY, worker_id uuid NOT NULL, day date NOT NULL,
 kind text NOT NULL CHECK(kind IN ('reward','penalty')), reason_code text NOT NULL REFERENCES nexus_payroll_private.discipline_reasons(code),
 reason_label text NOT NULL, minutes integer NOT NULL CHECK(minutes BETWEEN 1 AND 480), note text NOT NULL CHECK(length(note)<=500),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
 amount bigint NOT NULL DEFAULT 0 CHECK(amount>=0),
 actor uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), decided_by uuid, decided_at timestamptz, decision_note text
);
CREATE TABLE nexus_payroll_private.workforce_requests (
 id uuid PRIMARY KEY, worker_id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('advance','review')),
 amount bigint NOT NULL CHECK(amount>=0), note text NOT NULL CHECK(length(note)<=500),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','paid','resolved','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(), decided_by uuid, decided_at timestamptz, decision_note text
);
CREATE TABLE nexus_payroll_private.workforce_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, entity_id uuid NOT NULL, actor uuid NOT NULL, action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE nexus_payroll_private.discipline_reasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexus_payroll_private.discipline_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexus_payroll_private.workforce_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexus_payroll_private.workforce_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nexus_payroll_private.discipline_reasons,nexus_payroll_private.discipline_events,nexus_payroll_private.workforce_requests,nexus_payroll_private.workforce_audit FROM PUBLIC,anon,authenticated;
CREATE INDEX discipline_worker_day_idx ON nexus_payroll_private.discipline_events(worker_id,day);
CREATE INDEX workforce_request_worker_idx ON nexus_payroll_private.workforce_requests(worker_id,created_at DESC);
CREATE INDEX workforce_audit_entity_idx ON nexus_payroll_private.workforce_audit(entity_id,id);
CREATE FUNCTION nexus_payroll_private.workforce_worker(w uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $f$
 SELECT EXISTS(SELECT 1 FROM public.dtf_profiles WHERE id=w AND active AND role::text NOT IN ('admin','client')) OR EXISTS(SELECT 1 FROM nexus_chronos_private.personnel WHERE id=w AND active AND NOT EXISTS(SELECT 1 FROM public.dtf_profiles WHERE id=w))
$f$;
REVOKE ALL ON FUNCTION nexus_payroll_private.workforce_worker(uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION nexus_payroll_private.workforce_manager() RETURNS void LANGUAGE plpgsql STABLE SET search_path TO '' AS $f$
BEGIN IF auth.uid() IS NULL OR coalesce(public.dtf_my_role()::text,'') NOT IN ('admin','manager') THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501'; END IF; END
$f$;
REVOKE ALL ON FUNCTION nexus_payroll_private.workforce_manager() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.chronos_discipline_board() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE result jsonb; is_admin boolean;
BEGIN
 PERFORM nexus_payroll_private.workforce_manager(); is_admin:=public.dtf_my_role()::text='admin';
 SELECT jsonb_build_object('workers',coalesce((SELECT jsonb_agg(to_jsonb(w) ORDER BY w.name) FROM (SELECT id,full_name name,role::text job FROM public.dtf_profiles WHERE active AND role::text NOT IN ('admin','client') UNION ALL SELECT id,full_name,job FROM nexus_chronos_private.personnel n WHERE active AND NOT EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=n.id)) w),'[]'::jsonb),
 'reasons',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY code) FROM nexus_payroll_private.discipline_reasons r WHERE active),'[]'::jsonb),
 'events',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY created_at DESC) FROM (SELECT d.*,coalesce(p.full_name,n.full_name) worker_name,(SELECT full_name FROM public.dtf_profiles WHERE id=d.actor) actor_name FROM nexus_payroll_private.discipline_events d LEFT JOIN public.dtf_profiles p ON p.id=d.worker_id LEFT JOIN nexus_chronos_private.personnel n ON n.id=d.worker_id ORDER BY d.created_at DESC LIMIT 300) e),'[]'::jsonb),
 'requests',CASE WHEN is_admin THEN coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY created_at DESC) FROM (SELECT a.*,p.full_name worker_name FROM nexus_payroll_private.workforce_requests a LEFT JOIN public.dtf_profiles p ON p.id=a.worker_id ORDER BY (a.status IN ('pending','approved')) DESC,a.created_at DESC LIMIT 300) r),'[]'::jsonb) ELSE '[]'::jsonb END) INTO result;
 RETURN result;
END $f$;
CREATE FUNCTION public.chronos_discipline_add(p_id uuid,p_worker uuid,p_day date,p_code text,p_minutes integer,p_note text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE r nexus_payroll_private.discipline_reasons; old nexus_payroll_private.discipline_events; n text:=trim(coalesce(p_note,''));
BEGIN
 PERFORM nexus_payroll_private.workforce_manager();
 IF p_id IS NULL OR p_worker IS NULL OR NOT nexus_payroll_private.workforce_worker(p_worker) OR p_day IS NULL OR p_day>(now() AT TIME ZONE 'Africa/Algiers')::date OR p_day<(now() AT TIME ZONE 'Africa/Algiers')::date-366 OR p_minutes IS NULL OR p_minutes NOT BETWEEN 1 AND 480 OR length(n)>500 THEN RAISE EXCEPTION 'عملية غير صالحة'; END IF;
 SELECT * INTO r FROM nexus_payroll_private.discipline_reasons WHERE code=p_code AND active;
 IF NOT FOUND THEN RAISE EXCEPTION 'سبب غير صالح'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('discipline:'||p_id::text,0));
 SELECT * INTO old FROM nexus_payroll_private.discipline_events WHERE id=p_id;
 IF FOUND THEN
 IF old.actor=auth.uid() AND old.worker_id=p_worker AND old.day=p_day AND old.reason_code=p_code AND old.minutes=p_minutes AND old.note=n THEN RETURN p_id; END IF;
 RAISE EXCEPTION 'رقم العملية مستخدم';
 END IF;
 INSERT INTO nexus_payroll_private.discipline_events(id,worker_id,day,kind,reason_code,reason_label,minutes,note,actor) VALUES(p_id,p_worker,p_day,r.kind,r.code,r.label,p_minutes,n,auth.uid());
 INSERT INTO nexus_payroll_private.workforce_audit(entity_id,actor,action) VALUES(p_id,auth.uid(),'discipline_add');
 RETURN p_id;
END $f$;
CREATE FUNCTION public.chronos_discipline_decide(p_id uuid,p_status text,p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE e nexus_payroll_private.discipline_events; rate bigint; val bigint:=0;
BEGIN
 PERFORM nexus_payroll_private.require_admin();
 IF p_status IS NULL OR p_status NOT IN ('approved','rejected','cancelled') OR length(trim(coalesce(p_note,''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'أدخل سبب القرار'; END IF;
 SELECT * INTO e FROM nexus_payroll_private.discipline_events WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'غير موجود'; END IF;
 IF e.status=p_status THEN RETURN; END IF;
 IF NOT (e.status='pending' OR (e.status='approved' AND p_status='cancelled')) THEN RAISE EXCEPTION 'العملية مغلقة'; END IF;
 PERFORM nexus_payroll_private.lock_worker(e.worker_id);
 IF e.kind='reward' AND (p_status='approved' OR e.status='approved') THEN
  PERFORM nexus_payroll_private.check_day(e.worker_id,e.day);
  IF p_status='approved' THEN
   IF NOT EXISTS(SELECT 1 FROM nexus_payroll_private.chronos_days(e.day,e.day,e.worker_id) d WHERE NOT d.review AND d.minutes>0) THEN RAISE EXCEPTION 'راجع حضور اليوم أولاً'; END IF;
   SELECT r.rate INTO rate FROM nexus_payroll_private.rates r WHERE r.worker_id=e.worker_id AND r.effective<=e.day ORDER BY effective DESC LIMIT 1;
   IF rate IS NULL THEN RAISE EXCEPTION 'حدد سعر الساعة أولاً'; END IF;
   val:=round(e.minutes*rate::numeric/60)::bigint;
  END IF;
 END IF;
 -- A disciplinary finding may be approved, but never deducts earned wages automatically.
 UPDATE nexus_payroll_private.discipline_events SET status=p_status,amount=val,decided_by=auth.uid(),decided_at=now(),decision_note=trim(p_note) WHERE id=e.id;
 INSERT INTO nexus_payroll_private.workforce_audit(entity_id,actor,action,detail) VALUES(e.id,auth.uid(),'discipline_'||p_status,jsonb_build_object('note',p_note,'amount',val));
END $f$;
CREATE FUNCTION public.chronos_workforce_my() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE w uuid:=auth.uid();
BEGIN
 IF w IS NULL OR coalesce(public.dtf_my_role()::text,'client') IN ('admin','client') THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('events',coalesce((SELECT jsonb_agg(to_jsonb(e)-'actor'-'decided_by' ORDER BY created_at DESC) FROM (SELECT * FROM nexus_payroll_private.discipline_events WHERE worker_id=w ORDER BY created_at DESC LIMIT 200) e),'[]'::jsonb),
 'requests',coalesce((SELECT jsonb_agg(to_jsonb(r)-'decided_by' ORDER BY created_at DESC) FROM (SELECT * FROM nexus_payroll_private.workforce_requests WHERE worker_id=w ORDER BY created_at DESC LIMIT 200) r),'[]'::jsonb));
END $f$;
CREATE FUNCTION public.chronos_workforce_request(p_id uuid,p_kind text,p_amount bigint,p_note text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE w uuid:=auth.uid(); n text:=trim(coalesce(p_note,'')); old nexus_payroll_private.workforce_requests;
BEGIN
 IF w IS NULL OR coalesce(public.dtf_my_role()::text,'client') IN ('admin','client') THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_kind IS NULL OR p_kind NOT IN ('advance','review') OR p_amount IS NULL OR (p_kind='advance' AND p_amount NOT BETWEEN 1 AND 1000000000) OR (p_kind='review' AND (p_amount<>0 OR length(n)=0)) OR length(n)>500 THEN RAISE EXCEPTION 'طلب غير صالح'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workforce-request:'||w::text,0));
 SELECT * INTO old FROM nexus_payroll_private.workforce_requests WHERE id=p_id;
 IF FOUND THEN IF old.worker_id=w AND old.kind=p_kind AND old.amount=p_amount AND old.note=n THEN RETURN p_id; END IF; RAISE EXCEPTION 'رقم العملية مستخدم'; END IF;
 IF (SELECT count(*) FROM nexus_payroll_private.workforce_requests WHERE worker_id=w AND status IN ('pending','approved'))>=10 THEN RAISE EXCEPTION 'لديك طلبات مفتوحة كثيرة'; END IF;
 INSERT INTO nexus_payroll_private.workforce_requests(id,worker_id,kind,amount,note) VALUES(p_id,w,p_kind,p_amount,n);
 INSERT INTO nexus_payroll_private.workforce_audit(entity_id,actor,action) VALUES(p_id,w,'request_created');
 RETURN p_id;
END $f$;
CREATE FUNCTION public.chronos_workforce_decide(p_id uuid,p_status text,p_note text,p_method text DEFAULT NULL,p_source text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE r nexus_payroll_private.workforce_requests; n text:=trim(coalesce(p_note,''));
BEGIN
 PERFORM nexus_payroll_private.require_admin();
 IF p_status IS NULL OR p_status NOT IN ('approved','rejected','paid','resolved') OR length(n) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'قرار غير صالح'; END IF;
 SELECT * INTO r FROM nexus_payroll_private.workforce_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'غير موجود'; END IF;
 IF r.status=p_status THEN RETURN; END IF;
 IF NOT ((r.kind='advance' AND ((r.status='pending' AND p_status IN ('approved','rejected')) OR (r.status='approved' AND p_status IN ('paid','rejected')))) OR (r.kind='review' AND r.status='pending' AND p_status IN ('resolved','rejected'))) THEN RAISE EXCEPTION 'انتقال غير صالح'; END IF;
 IF p_status='paid' THEN
  PERFORM public.dtf_treasury_payroll_advance(r.worker_id,(clock_timestamp() AT TIME ZONE 'Africa/Algiers')::date,r.amount,n,r.id,p_method,p_source);
 END IF;
 UPDATE nexus_payroll_private.workforce_requests SET status=p_status,decided_by=auth.uid(),decided_at=now(),decision_note=n WHERE id=r.id;
 INSERT INTO nexus_payroll_private.workforce_audit(entity_id,actor,action,detail) VALUES(r.id,auth.uid(),'request_'||p_status,jsonb_build_object('note',n,'method',p_method,'source',p_source));
END $f$;
CREATE FUNCTION nexus_payroll_private.discipline_reward(w uuid,d date) RETURNS jsonb LANGUAGE sql STABLE SET search_path TO '' AS $f$
 SELECT jsonb_build_object('reward_minutes',coalesce(sum(minutes),0),'reward_amount',coalesce(sum(amount),0)) FROM nexus_payroll_private.discipline_events WHERE worker_id=w AND day=d AND kind='reward' AND status='approved'
$f$;
REVOKE ALL ON FUNCTION nexus_payroll_private.discipline_reward(uuid,date) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.chronos_discipline_board() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chronos_discipline_board() TO authenticated;
REVOKE ALL ON FUNCTION public.chronos_discipline_add(uuid,uuid,date,text,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chronos_discipline_add(uuid,uuid,date,text,integer,text) TO authenticated;
REVOKE ALL ON FUNCTION public.chronos_discipline_decide(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chronos_discipline_decide(uuid,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.chronos_workforce_my() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chronos_workforce_my() TO authenticated;
REVOKE ALL ON FUNCTION public.chronos_workforce_request(uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chronos_workforce_request(uuid,text,bigint,text) TO authenticated;
REVOKE ALL ON FUNCTION public.chronos_workforce_decide(uuid,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chronos_workforce_decide(uuid,text,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.chronos_personnel_estimate(p_kind text, p_id uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb;
begin
 perform nexus_chronos_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>public.dtf_today() then raise exception 'period_invalid' using errcode='22023';end if;
 if p_kind is null or not ((p_kind='account' and exists(select 1 from public.dtf_profiles where id=p_id and role::text not in ('admin','client') and auth_user_id=id))
 or (p_kind='local' and exists(select 1 from nexus_chronos_private.personnel where id=p_id))) then raise exception 'personnel_invalid' using errcode='22023';end if;
 with valued as (
 select d.day,d.minutes,d.review,r.rate,case when d.review or r.rate is null then null else (nexus_payroll_private.smart_daily(d.day,d.minutes,r.rate)->>'amount')::bigint+(nexus_payroll_private.discipline_reward(p_id,d.day)->>'reward_amount')::bigint end amount,
 case when d.review or r.rate is null then '{}'::jsonb else (nexus_payroll_private.smart_daily(d.day,d.minutes,r.rate)-'amount')||nexus_payroll_private.discipline_reward(p_id,d.day) end as breakdown
 from nexus_payroll_private.chronos_days(p_from,p_to,p_id) d
 left join lateral(select rate from nexus_payroll_private.rates where worker_id=p_id and effective<=d.day order by effective desc limit 1) r on true
 )
 select jsonb_build_object('estimate_only',true,'from',p_from,'to',p_to,'minutes',coalesce(sum(minutes),0),'gross_estimate',coalesce(sum(amount),0),'review_days',count(*) filter(where review),'missing_rate_days',count(*) filter(where rate is null),'lines',coalesce(jsonb_agg(jsonb_build_object('day',day,'minutes',minutes,'review',review,'rate',rate,'amount',amount)||coalesce(breakdown,'{}'::jsonb) order by day),'[]'::jsonb)) into v from valued;
 return v;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_payroll_cost_report(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin perform nexus_payroll_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 with closed_lines as (
  select p.worker_id,(l->>'date')::date as day,(l->>'amount')::bigint as amount,false as review
  from nexus_payroll_private.periods p cross join lateral jsonb_array_elements(p.snapshot->'lines') l
  where p.from_day<=p_to and p.to_day>=p_from and (l->>'date')::date between p_from and p_to
 ), combined as (
  select worker_id,day,minutes,review from nexus_payroll_private.chronos_days(p_from,p_to,null)
 ), open_lines as (
  select c.worker_id,c.day,case when c.review or r.rate is null then 0 else (nexus_payroll_private.smart_daily(c.day,c.minutes,r.rate)->>'amount')::bigint+(nexus_payroll_private.discipline_reward(c.worker_id,c.day)->>'reward_amount')::bigint end amount,(c.review or r.rate is null) review
  from combined c left join lateral(select rate from nexus_payroll_private.rates where worker_id=c.worker_id and effective<=c.day order by effective desc limit 1)r on true
  where not exists(select 1 from nexus_payroll_private.periods p where p.worker_id=c.worker_id and c.day between p.from_day and p.to_day)
 ), daily as (
  select day,sum(amount) amount,count(*) filter(where review) pending,count(*) entries from (select * from closed_lines union all select * from open_lines)x group by day
 )
 select jsonb_build_object('days',coalesce((select jsonb_agg(jsonb_build_object('day',g::date,'amount',coalesce(d.amount,0),'pending',coalesce(d.pending,0),'entries',coalesce(d.entries,0)) order by g) from generate_series(p_from,p_to,interval '1 day')g left join daily d on d.day=g::date),'[]'::jsonb),
 'gross',coalesce((select sum(amount) from daily),0),'pending',coalesce((select sum(pending) from daily),0),'entries',coalesce((select sum(entries) from daily),0),
 'advances',coalesce((select sum(amount) from nexus_payroll_private.advances where day between p_from and p_to),0),
 'payments',coalesce((select sum(amount) from nexus_payroll_private.slips where (at at time zone 'Africa/Algiers')::date between p_from and p_to),0),
 'cash_payments',coalesce((select sum(amount) from nexus_payroll_private.slips where snapshot->>'method'='cash' and (at at time zone 'Africa/Algiers')::date between p_from and p_to),0),
 'cash_advances',coalesce((select sum(amount) from nexus_payroll_private.advances where method='cash' and day between p_from and p_to),0),
 'unknown_advances',coalesce((select sum(amount) from nexus_payroll_private.advances where method='unknown' and day between p_from and p_to),0),
 'workers_without_rate',coalesce((select count(*) from (select id from public.dtf_profiles where active and role::text not in ('admin','client') union select id from nexus_chronos_private.personnel where active) p where not exists(select 1 from nexus_payroll_private.rates r where r.worker_id=p.id and r.effective<=p_to)),0)) into result;
 return result;
end$function$;

CREATE OR REPLACE FUNCTION nexus_payroll_private.preview_worker(p_worker uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare per nexus_payroll_private.periods;v_lines jsonb;v_advances jsonb;v_gross bigint;v_advance bigint;v_paid bigint;v_minutes integer;issues boolean;v_name text;v_carry bigint;
begin

 if p_worker is null or not (exists(select 1 from public.dtf_profiles where id=p_worker and role::text not in ('admin','client')) or (exists(select 1 from nexus_chronos_private.personnel where id=p_worker) and not exists(select 1 from public.dtf_profiles where id=p_worker))) or p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة أو عامل غير صالح';end if;
 select * into per from nexus_payroll_private.periods where worker_id=p_worker and from_day=p_from and to_day=p_to;
 if found then
  select coalesce(sum(amount),0) into v_paid from nexus_payroll_private.slips where period_id=per.id;
  return per.snapshot||jsonb_build_object('paid',v_paid,'remaining',greatest(0,(per.snapshot->>'gross')::bigint-(per.snapshot->>'advance')::bigint-v_paid),'carryOut',greatest(0,(per.snapshot->>'advance')::bigint-(per.snapshot->>'gross')::bigint));
 end if;
 if exists(select 1 from nexus_payroll_private.periods where worker_id=p_worker and from_day<=p_to and to_day>=p_from) then raise exception 'الفترة تتداخل مع كشف محفوظ؛ اختر نفس الفترة الأصلية';end if;
  perform nexus_payroll_private.check_period_order(p_worker,p_from,p_to);
  with combined as (
   select day,minutes,review,clock_in,clock_out,'zkteco'::text source,null::text reason
   from nexus_payroll_private.chronos_days(p_from,p_to,p_worker)
  ), valued as (
   select c.*,r.rate,case when c.review or r.rate is null then null else (nexus_payroll_private.smart_daily(c.day,c.minutes,r.rate)->>'amount')::bigint+(nexus_payroll_private.discipline_reward(p_worker,c.day)->>'reward_amount')::bigint end amount,
   case when c.review or r.rate is null then '{}'::jsonb else (nexus_payroll_private.smart_daily(c.day,c.minutes,r.rate)-'amount')||nexus_payroll_private.discipline_reward(p_worker,c.day) end as breakdown
   from combined c left join lateral(select rate from nexus_payroll_private.rates where worker_id=p_worker and effective<=c.day order by effective desc limit 1)r on true
  )
  select coalesce(jsonb_agg(jsonb_build_object('date',day,'minutes',minutes,'review',review,'source',source,'reason',reason,'in',clock_in,'out',clock_out,'rate',rate,'amount',amount)||coalesce(breakdown,'{}'::jsonb) order by day),'[]'::jsonb),coalesce(sum(amount),0),coalesce(sum(minutes),0),coalesce(bool_or(amount is null),false)
  into v_lines,v_gross,v_minutes,issues from valued;

 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'workerId',a.worker_id,'date',a.day,'amount',a.amount,'note',a.note,'at',a.at,'method',a.method) order by a.day,a.at),'[]'::jsonb),coalesce(sum(a.amount),0) into v_advances,v_advance
 from nexus_payroll_private.advances a where a.worker_id=p_worker and a.day<=p_to
 and not exists(select 1 from nexus_payroll_private.periods h where h.worker_id=p_worker and (a.day between h.from_day and h.to_day or exists(select 1 from jsonb_array_elements(h.snapshot->'advances') j where j->>'id'=a.id::text)));
 select coalesce((select greatest(0,(h.snapshot->>'advance')::bigint-(h.snapshot->>'gross')::bigint) from nexus_payroll_private.periods h where h.worker_id=p_worker and h.to_day<p_from order by h.to_day desc limit 1),0) into v_carry;
 v_advance:=v_advance+v_carry;
 select coalesce((select full_name from public.dtf_profiles where id=p_worker),(select full_name from nexus_chronos_private.personnel where id=p_worker)) into v_name;
 return jsonb_build_object('workerId',p_worker,'workerName',v_name,'from',p_from,'to',p_to,'lines',v_lines,'advances',v_advances,'gross',v_gross,'advance',v_advance,'minutes',v_minutes,'paid',0,'remaining',greatest(0,v_gross-v_advance),'carryIn',v_carry,'carryOut',greatest(0,v_advance-v_gross),'issues',(issues or not nexus_payroll_private.chronos_sync_ready() or not exists(select 1 from nexus_payroll_private.chronos_activation where verified_at is not null) or not exists(select 1 from nexus_payroll_private.chronos_links() l where l.worker_id=p_worker and l.valid_from<=p_to and (l.valid_to is null or l.valid_to>=p_from))), 'source','ZKTECO','live_verified',exists(select 1 from nexus_payroll_private.chronos_activation where verified_at is not null),'locked',false);
end$function$;
DO $test$ BEGIN IF (SELECT count(*) FROM nexus_payroll_private.discipline_reasons WHERE kind='penalty')<>17 OR (SELECT count(*) FROM nexus_payroll_private.discipline_reasons WHERE kind='reward')<>8 THEN RAISE EXCEPTION 'reason count'; END IF; IF (nexus_payroll_private.discipline_reward(gen_random_uuid(),current_date)->>'reward_amount')::bigint<>0 THEN RAISE EXCEPTION 'empty reward'; END IF; END $test$;

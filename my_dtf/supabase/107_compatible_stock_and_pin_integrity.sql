BEGIN;
CREATE OR REPLACE FUNCTION public.dtf_consume_film(p_meters numeric, p_kind dtf_move_kind, p_order uuid, p_note text, p_machine uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare need numeric := p_meters; r dtf_rolls; take numeric; alert numeric; mname text; svc text;
begin
  if need is null or need <= 0 then return; end if;
  select roll_alert_m into alert from dtf_settings where id = 1;
  select name,service_id into mname,svc from dtf_machines where id = p_machine;
  if p_machine is not null and svc is null then raise exception 'Unknown machine';end if;
  loop
    select * into r from dtf_rolls where status = 'active' and machine_id is not distinct from p_machine for update;
    if r.id is null then
      update dtf_rolls set status = 'active', activated_at = now(), machine_id = p_machine
      where id = (select id from dtf_rolls where status = 'stock' and remaining_m > 0
        and (case when p_machine is null then material_code is null else nexus_materials_private.roll_service(material_code)=svc end)
        order by purchased_at, code limit 1 for update)
      returning * into r;
      if r.id is not null and p_machine is not null then
        insert into dtf_machine_events (machine_id, kind, note, actor_id) values (p_machine, 'roll', 'تركيب تلقائي للرولو رقم ' || r.code, auth.uid());
      end if;
    end if;
    if r.id is null then
      insert into dtf_film_moves (roll_id, order_id, meters, kind, note, actor_id, machine_id)
      values (null, p_order, need, p_kind, coalesce(p_note, '') || ' [بدون رولو]', auth.uid(), p_machine);
      insert into dtf_notifications (user_id, title, body)
        select id, 'لا يوجد رولو متوافق', 'سُجّل ' || need || ' م دون رولو متوافق' || coalesce(' على '||mname,'') || ' — راجع المخزون وصنّف المادة'
        from dtf_profiles where role in ('admin', 'manager') and active;
      return;
    end if;
    take := least(need, r.remaining_m);
    update dtf_rolls set remaining_m = remaining_m - take,
      status = case when remaining_m - take <= 0.0001 then 'finished'::dtf_roll_status else status end,
      finished_at = case when remaining_m - take <= 0.0001 then now() else finished_at end
    where id = r.id returning * into r;
    insert into dtf_film_moves (roll_id, order_id, meters, kind, note, actor_id, machine_id)
    values (r.id, p_order, take, p_kind, p_note, auth.uid(), p_machine);
    if r.status = 'active' and r.remaining_m <= alert and not r.alerted then
      update dtf_rolls set alerted = true where id = r.id;
      insert into dtf_notifications (user_id, title, body)
        select id, 'الرولو رقم ' || r.code || coalesce(' على ' || mname, '') || ' قارب على الانتهاء', 'بقي ' || r.remaining_m || ' م — جهّز الرولو التالي'
        from dtf_profiles where role in ('admin', 'manager', 'printer') and active;
    end if;
    need := need - take;
    exit when need <= 0.0001;
  end loop;
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_check_pin(p_pin text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare h text;
begin
  if auth.uid() is null or p_pin is null or p_pin !~ '^[0-9]{4,6}$' then raise exception 'الرمز السري غير صحيح' using errcode='22023';end if;
  select pin_hash into h from dtf_staff_pins where user_id = auth.uid();
  if h is null then raise exception 'اختر رمزك السري أولاً'; end if;
  if crypt(p_pin, h) IS DISTINCT FROM h then raise exception 'الرمز السري غير صحيح'; end if;
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_pin_set(p_new text, p_old text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare h text;
begin
  if dtf_my_role() is null or dtf_my_role() = 'client' then raise exception 'Réservé au personnel'; end if;
  if p_new is null or p_new !~ '^[0-9]{4,6}$' then raise exception 'الرمز يجب أن يكون من 4 إلى 6 أرقام'; end if;
  select pin_hash into h from dtf_staff_pins where user_id = auth.uid();
  if h is not null and (p_old is null or crypt(p_old, h) <> h) then raise exception 'الرمز القديم غير صحيح'; end if;
  insert into dtf_staff_pins (user_id, pin_hash) values (auth.uid(), crypt(p_new, gen_salt('bf')))
  on conflict (user_id) do update set pin_hash = excluded.pin_hash, updated_at = now();
end $function$
;
ALTER POLICY industrial_handover_read ON public.dtf_machine_handover USING (public.dtf_is_staff_admin() OR (public.dtf_my_role()='printer'::public.dtf_role AND operator_id=(select auth.uid())));
ALTER POLICY "dtf notes lecture" ON public.dtf_ratings USING (client_id=(select auth.uid()) OR public.dtf_is_staff_admin());
ALTER FUNCTION public.dtf_fold(text) SET search_path=pg_catalog,public;
ALTER FUNCTION public.dtf_order_due(public.dtf_orders) SET search_path=pg_catalog,public;
REVOKE EXECUTE ON FUNCTION public.dtf_create_order(numeric,public.dtf_delivery_mode,numeric,text,text,text,text,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_create_order(numeric,public.dtf_delivery_mode,numeric,text,text,text,text,text,text,text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
begin;
CREATE OR REPLACE FUNCTION public.dtf_log_maintenance(p_machine uuid, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'اكتب ما تمّ'; end if;
  perform dtf_require_shift();
  perform dtf_industrial_require_machine(p_machine);
  insert into dtf_machine_events (machine_id, kind, note, actor_id) values (p_machine, 'maintenance', trim(p_note), auth.uid());
end $function$;
CREATE OR REPLACE FUNCTION public.dtf_set_printexp_settings(p_auto boolean, p_margin_cm numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager') then raise exception 'Réservé à l''administration'; end if;
  update dtf_settings set printexp_auto_deduct = coalesce(p_auto, printexp_auto_deduct),
    printexp_margin_cm = greatest(0, least(100, coalesce(p_margin_cm, printexp_margin_cm))) where id = 1;
end $function$;
commit;
-- Additional dependencies absent from the disposable minimal fixture.
alter table dtf_orders add column if not exists reject_reason text;
CREATE OR REPLACE FUNCTION public.dtf_claim_order(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if dtf_my_role() is distinct from 'designer' then raise exception 'خاص بالمصممين'; end if;
  perform dtf_require_shift();
  update dtf_orders set status = 'in_design', designer_id = auth.uid()
   where id = p_order and status = 'new' and designer_id is null and (order_kind = 'design' or return_reason is not null);
  if not found then raise exception 'أخذ مصمم آخر هذه الطلبية أو لم تعد متاحة'; end if;
end $function$
;

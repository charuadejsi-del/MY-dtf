begin;
CREATE OR REPLACE FUNCTION nexus_push_private.personal_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid; k text;
begin
 if TG_OP='INSERT' then return NEW; end if;
 if NEW.status is distinct from OLD.status then
   k:=case NEW.status::text when 'in_design' then 'design' when 'ready_to_print' then 'ready_print' when 'printing' then 'printing' when 'printed' then 'printed' when 'ready_pickup' then 'pickup' when 'shipped' then 'shipped' when 'delivered' then 'delivered' when 'rejected' then 'rejected' when 'cancelled' then 'cancelled' else null end;
   if k is not null then perform nexus_push_private.personal_event(NEW.client_id,'client',k); end if;
 end if;
 if NEW.designer_id is not null and NEW.status='in_design' and (NEW.designer_id is distinct from OLD.designer_id or NEW.status is distinct from OLD.status) then
   perform nexus_push_private.personal_event(NEW.designer_id,'pro','design_task');
 end if;
 if NEW.status='ready_to_print' and (NEW.status is distinct from OLD.status or NEW.printer_id is distinct from OLD.printer_id or NEW.machine_id is distinct from OLD.machine_id or NEW.industrial_priority is distinct from OLD.industrial_priority) then
   for u in select p.id from public.dtf_profiles p join public.dtf_machines m on m.assigned_operator_id=p.id and m.active where p.active and p.role='printer' and (NEW.printer_id is null or p.id=NEW.printer_id) and (NEW.machine_id is null or m.id=NEW.machine_id) loop
     perform nexus_push_private.personal_event(u,'pro','print_task');
   end loop;
 end if;
 if NEW.status in ('printed','ready_pickup') and OLD.status is distinct from NEW.status then perform nexus_push_private.personal_event(NEW.printer_id,'pro','printed'); end if;
 if NEW.manager_id is not null and NEW.manager_id is distinct from OLD.manager_id then perform nexus_push_private.personal_event(NEW.manager_id,'pro','assignment'); end if;
 return NEW;
exception when others then raise warning 'Nexus personal order alert failed'; return NEW;
end $function$;
commit;
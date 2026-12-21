-- Extend the existing invalidation-only journal. No operational data or role privileges are exposed.
ALTER TABLE public.dtf_section_events DROP CONSTRAINT dtf_section_events_section_check;
ALTER TABLE public.dtf_section_events ADD CONSTRAINT dtf_section_events_section_check CHECK(section IN ('bins','counter','ready','treasury','cashbox','stock','catalog','quotes_staff','attendance','confirmations'));
DROP POLICY IF EXISTS dtf_section_events_read ON public.dtf_section_events;
CREATE POLICY dtf_section_events_read ON public.dtf_section_events FOR SELECT TO authenticated USING (
 CASE section
  WHEN 'catalog' THEN (SELECT public.dtf_my_role()) IS NOT NULL
  WHEN 'cashbox' THEN (SELECT public.dtf_my_role())::text='admin'
  WHEN 'ready' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager','counter','printer','presser')
  WHEN 'quotes_staff' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager')
  WHEN 'attendance' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager')
  WHEN 'confirmations' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager')
  ELSE (SELECT public.dtf_my_role())::text IN ('admin','manager','counter')
 END
);
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_press_events;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_press_events REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('ready');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_press_events;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_press_events REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('ready');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_press_events;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_press_events REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('ready');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_attendance;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_attendance REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('attendance');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_attendance;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_attendance REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('attendance');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_attendance;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_attendance REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('attendance');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_order_images;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_order_images REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('confirmations');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_order_images;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_order_images REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('confirmations');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_order_images;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_order_images REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('confirmations');
DROP TRIGGER IF EXISTS nexus_section_staff_display ON public.dtf_profiles;
CREATE TRIGGER nexus_section_staff_display AFTER UPDATE OF full_name,phone,role,trusted,active,client_code ON public.dtf_profiles
 FOR EACH ROW WHEN ((OLD.full_name,OLD.phone,OLD.role,OLD.trusted,OLD.active,OLD.client_code) IS DISTINCT FROM (NEW.full_name,NEW.phone,NEW.role,NEW.trusted,NEW.active,NEW.client_code))
 EXECUTE FUNCTION nexus_section_private.emit('ready','confirmations','attendance','quotes_staff');

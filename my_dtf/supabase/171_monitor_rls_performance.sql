-- 171: lightweight monitor and logically equivalent RLS consolidation.
-- No industrial RPC, collector, notification or production data changes.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '20s';

CREATE OR REPLACE FUNCTION nexus_monitor_private.counters()
RETURNS TABLE(api_calls bigint, internal_calls bigint, live_writes bigint, conns integer, active integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT s.api_calls, s.internal_calls,
    (SELECT coalesce(n_tup_upd+n_tup_ins,0)::bigint FROM pg_catalog.pg_stat_user_tables WHERE schemaname='public' AND relname='dtf_machine_live'),
    a.conns, a.active
  FROM (
    SELECT coalesce(sum(st.calls) FILTER (WHERE r.rolname IN ('authenticated','anon','service_role')),0)::bigint AS api_calls,
           coalesce(sum(st.calls) FILTER (WHERE r.rolname NOT IN ('authenticated','anon','service_role')),0)::bigint AS internal_calls
    FROM extensions.pg_stat_statements(false) st JOIN pg_catalog.pg_roles r ON r.oid=st.userid
  ) s CROSS JOIN (
    SELECT count(*)::int AS conns, count(*) FILTER (WHERE state='active')::int AS active
    FROM pg_catalog.pg_stat_activity WHERE datname=current_database()
  ) a;
$fn$;
REVOKE ALL ON FUNCTION nexus_monitor_private.counters() FROM PUBLIC, anon, authenticated;

-- Preserve the exact OR of the two original permissive INSERT predicates.
-- The existing restrictive active-account policy remains untouched.
DROP POLICY IF EXISTS "dtf chat atelier envoie" ON public.dtf_messages;
DROP POLICY IF EXISTS "dtf chat client envoie" ON public.dtf_messages;
DROP POLICY IF EXISTS dtf_messages_insert_equivalent ON public.dtf_messages;
CREATE POLICY dtf_messages_insert_equivalent ON public.dtf_messages FOR INSERT TO authenticated
WITH CHECK (
  (public.dtf_is_staff_admin() AND sender_id = (SELECT auth.uid()) AND from_staff)
  OR
  (client_id = (SELECT auth.uid()) AND sender_id = (SELECT auth.uid()) AND NOT from_staff
   AND (order_id IS NULL OR EXISTS (SELECT 1 FROM public.dtf_orders o WHERE o.id = dtf_messages.order_id AND o.client_id = (SELECT auth.uid()))))
);

-- SELECT was already unrestricted for anon/authenticated; keep it as-is.
-- Split the original ALL admin policy into its three write actions.
DROP POLICY IF EXISTS "services admin" ON public.dtf_services;
DROP POLICY IF EXISTS dtf_services_admin_insert ON public.dtf_services;
DROP POLICY IF EXISTS dtf_services_admin_update ON public.dtf_services;
DROP POLICY IF EXISTS dtf_services_admin_delete ON public.dtf_services;
CREATE POLICY dtf_services_admin_insert ON public.dtf_services FOR INSERT TO authenticated
WITH CHECK (public.dtf_my_role() = 'admin'::public.dtf_role);
CREATE POLICY dtf_services_admin_update ON public.dtf_services FOR UPDATE TO authenticated
USING (public.dtf_my_role() = 'admin'::public.dtf_role) WITH CHECK (public.dtf_my_role() = 'admin'::public.dtf_role);
CREATE POLICY dtf_services_admin_delete ON public.dtf_services FOR DELETE TO authenticated
USING (public.dtf_my_role() = 'admin'::public.dtf_role);

-- Anonymous users still see only enabled contacts; authenticated users get
-- precisely the original enabled OR admin condition, including NULL semantics.
DROP POLICY IF EXISTS dtf_support_read_active ON public.dtf_support_contacts;
DROP POLICY IF EXISTS dtf_support_read_admin ON public.dtf_support_contacts;
DROP POLICY IF EXISTS dtf_support_read_anon ON public.dtf_support_contacts;
DROP POLICY IF EXISTS dtf_support_read_authenticated ON public.dtf_support_contacts;
CREATE POLICY dtf_support_read_anon ON public.dtf_support_contacts FOR SELECT TO anon USING (enabled);
CREATE POLICY dtf_support_read_authenticated ON public.dtf_support_contacts FOR SELECT TO authenticated
USING (enabled OR ((SELECT public.dtf_my_role())::text = 'admin'));

COMMIT;

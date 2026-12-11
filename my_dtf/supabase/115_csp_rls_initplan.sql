-- 115 — Politique de lecture des prix spéciaux : auth.uid() évalué une seule fois par requête (avis Supabase « auth_rls_initplan »).
drop policy if exists csp_read on public.dtf_client_service_prices;
create policy csp_read on public.dtf_client_service_prices for select to authenticated
  using (client_id = (select auth.uid()) or (select public.dtf_is_staff_admin()) or (select public.dtf_my_role()) = 'counter');

-- 120 — Droit de lecture sur les nouvelles tables (couleurs, remises livreur, journal équipe). Les lignes restent filtrées par RLS.
grant select on public.dtf_option_colors to authenticated;
grant select on public.dtf_courier_handovers to authenticated;
grant select on public.dtf_staff_log to authenticated;

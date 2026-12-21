-- 180 · NEXUS CHRONOS — owner's manual payroll unlock, recorded as such (never disguised as a live test).
-- Adds manual_reason; activation is valid either with a live verification session or with an explicit manual reason.
alter table nexus_payroll_private.chronos_activation add column if not exists manual_reason text
  check (manual_reason is null or length(trim(manual_reason)) between 10 and 400);
alter table nexus_payroll_private.chronos_activation drop constraint chronos_activation_check;
alter table nexus_payroll_private.chronos_activation add constraint chronos_activation_check check (
  (verified_at is null and verified_by is null and verification_session is null and manual_reason is null)
  or (verified_at is not null and verified_by is not null and (verification_session is not null or manual_reason is not null)));

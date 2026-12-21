-- 122 — Allègement des tâches planifiées (appliqué le 11/12/2026)
-- * Notifications push : toutes les 30 s -> toutes les minutes (moins de journaux, retard max +30 s).
-- * Surveillance « NEXUS machine shadow v3 » arrêtée à la demande du propriétaire
--   (non utilisée par les applications ; données conservées dans nexus_shadow_private).
--
-- Pour réactiver la surveillance : select cron.schedule('nexus-machine-shadow-v3','* * * * *','select nexus_shadow_private.tick();');

select cron.alter_job((select jobid from cron.job where jobname = 'dtf-nexus-push-dispatch'), schedule := '* * * * *');
select cron.unschedule(jobid) from cron.job where jobname = 'nexus-machine-shadow-v3';

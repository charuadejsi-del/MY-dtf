-- Rapport des problèmes de paie (lecture seule, admin) : par ouvrier et par jour, avec la cause.
-- Sert à afficher le rapport de profit même quand des jours d'ouvriers sont à vérifier, en montrant où sont les problèmes.
-- statuts : ok, closed (période déjà clôturée), no_punch (aucun pointage), incomplete (entrée ou sortie manquante), long (>= 12 h), review (autre), no_rate (pas de taux horaire)
create or replace function public.dtf_payroll_problems(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform nexus_payroll_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 with names as (
  select distinct on (id) id,full_name from (
   select id,full_name from public.dtf_profiles where role::text not in ('admin','client')
   union all select id,full_name from nexus_chronos_private.personnel
  ) x order by id
 ), base as (
  select c.worker_id,c.day,c.minutes,c.review,c.clock_in,c.clock_out,r.rate,
   exists(select 1 from nexus_payroll_private.periods p where p.worker_id=c.worker_id and c.day between p.from_day and p.to_day) closed
  from nexus_payroll_private.chronos_days(p_from,p_to,null) c
  left join lateral(select rate from nexus_payroll_private.rates where worker_id=c.worker_id and effective<=c.day order by effective desc limit 1) r on true
 ), st as (
  select b.*,case
   when closed then 'closed'
   when rate is null then 'no_rate'
   when not review then 'ok'
   when clock_in is null and clock_out is null then 'no_punch'
   when clock_in is null or clock_out is null then 'incomplete'
   when minutes>=720 then 'long'
   else 'review' end status
  from base b
 ), ids as (
  select worker_id id from st
  union select id from public.dtf_profiles where active and role::text not in ('admin','client')
  union select id from nexus_chronos_private.personnel where active
 ), ws as (
  select i.id,coalesce(n.full_name,'عامل') name,
   (select rate from nexus_payroll_private.rates r where r.worker_id=i.id and r.effective<=p_to order by effective desc limit 1) rate,
   coalesce((select jsonb_agg(jsonb_build_object('day',s.day,'minutes',s.minutes,
     'in',to_char(s.clock_in at time zone 'Africa/Algiers','HH24:MI'),'out',to_char(s.clock_out at time zone 'Africa/Algiers','HH24:MI'),
     'status',s.status) order by s.day) from st s where s.worker_id=i.id),'[]'::jsonb) lines
  from ids i left join names n on n.id=i.id
 )
 select jsonb_build_object(
  'workers',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'rate',rate,'lines',lines) order by name) from ws),'[]'::jsonb),
  'counts',jsonb_build_object(
   'no_punch',(select count(*) from st where status='no_punch'),
   'incomplete',(select count(*) from st where status='incomplete'),
   'long',(select count(*) from st where status='long'),
   'review',(select count(*) from st where status='review'),
   'no_rate',(select count(*) from st where status='no_rate'),
   'total',(select count(*) from st where status not in ('ok','closed')),
   'workers',(select count(distinct worker_id) from st where status not in ('ok','closed')),
   'ok',(select count(*) from st where status in ('ok','closed'))
  )) into result;
 return result;
end$$;
revoke all on function public.dtf_payroll_problems(date,date) from public,anon,authenticated;
grant execute on function public.dtf_payroll_problems(date,date) to authenticated;

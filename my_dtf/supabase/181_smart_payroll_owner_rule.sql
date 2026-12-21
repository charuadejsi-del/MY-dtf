-- 181 · SMART PAYROLL — owner's daily rule (replaces the per-minute overtime of the previous version).
--  * Up to the normal threshold (8 h): hourly rate + meal allowance per hour worked (25 DA/h → 200 DA for 8 h).
--  * Less than one full hour above the threshold: the extra minutes are NOT paid, the meal allowance stays.
--  * One full hour or more above the threshold: the day's meal allowance is cancelled and ALL extra minutes
--    are paid at the overtime percentage (150 %).
-- Saved payroll periods keep their stored snapshots; only open periods are recalculated.

create or replace function nexus_payroll_private.smart_daily(p_day date, p_minutes integer, p_rate bigint)
 returns jsonb language sql stable strict set search_path to ''
as $function$
 with policy as (
  select * from nexus_payroll_private.smart_policy_versions where superseded_at is null and effective_day<=p_day order by effective_day desc,id desc limit 1
 ), split as (
  select least(p_minutes,coalesce(p.normal_minutes,p_minutes)) normal,
   greatest(p_minutes-coalesce(p.normal_minutes,p_minutes),0) extra,
   p.id as policy_id,p.effective_day,p.normal_minutes as threshold,p.meal_cents_per_hour,p.overtime_percent
  from (select 1) seed left join policy p on true
 ), ruled as (
  select *, (policy_id is not null and extra>=60) as ot from split
 ), valued as (
  select *,round(normal*p_rate::numeric/60)::bigint base,
   case when ot then 0 else round(normal*coalesce(meal_cents_per_hour,0)::numeric/60)::bigint end meal,
   case when policy_id is null then round(extra*p_rate::numeric/60)::bigint
        when ot then round(extra*p_rate::numeric*coalesce(overtime_percent,100)/6000)::bigint else 0 end overtime,
   case when policy_id is not null and not ot then extra else 0 end unpaid
  from ruled
 )
 select jsonb_build_object('normal_minutes',normal,'overtime_minutes',case when policy_id is null or ot then extra else 0 end,
  'unpaid_minutes',unpaid,'meal_cancelled',ot,
  'normal_amount',base,'meal_amount',meal,'overtime_amount',overtime,'amount',base+meal+overtime,
  'smart_policy',policy_id is not null,'policy_id',policy_id,'policy_effective_day',effective_day,'policy_normal_minutes',threshold,
  'policy_meal_cents_per_hour',meal_cents_per_hour,'policy_overtime_percent',overtime_percent) from valued
 where p_minutes>=0 and p_minutes<=1440 and p_rate>=0;
$function$;

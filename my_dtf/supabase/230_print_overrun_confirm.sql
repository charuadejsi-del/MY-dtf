-- Fenêtre rouge au poste d'impression : le métrage réellement imprimé dépasse celui de la commande.
-- Le travailleur ne voit AUCUN prix. « تأكيد » réutilise dtf_printer_set_length (même prix du mètre,
-- le client est notifié du nouveau métrage et du nouveau montant) ; « لا » mémorise le refus.
create table if not exists public.dtf_print_overrun_answers (
  order_id uuid not null references public.dtf_orders(id) on delete cascade,
  printed_m numeric not null,
  answer text not null check (answer in ('confirmed','dismissed')),
  answered_by uuid,
  answered_at timestamptz not null default now(),
  primary key (order_id, printed_m)
);
alter table public.dtf_print_overrun_answers enable row level security;
revoke all on public.dtf_print_overrun_answers from public, anon, authenticated;

create or replace function public.dtf_print_overrun_pending() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare r text; res jsonb;
begin
  r := coalesce(public.dtf_my_role()::text,'');
  if auth.uid() is null or r not in ('admin','manager','printer') then raise exception 'غير مسموح'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('order_id',x.id,'code',x.code,'machine',x.machine,'order_m',x.billed_meters,'printed_m',x.accepted) order by x.print_finished_at),'[]'::jsonb) into res
  from (
    select o.id,o.code,o.billed_meters,o.print_finished_at,m.name machine,p.accepted
    from public.dtf_orders o
    cross join lateral (select (nexus_quality_private.production_progress(o.id)->>'accepted_m')::numeric accepted) p
    left join public.dtf_machines m on m.id=o.machine_id
    where o.order_type='print' and o.status::text in ('printed','ready_pickup')
      and o.print_finished_at>now()-interval '24 hours'
      and (r in ('admin','manager') or o.printer_id=auth.uid())
      and coalesce(o.billed_meters,0)>0 and coalesce(o.price_per_meter,0)>0
      and not coalesce(o.needs_confirmation,false)
      and p.accepted>o.billed_meters+0.05
      and not exists(select 1 from public.dtf_print_overrun_answers a where a.order_id=o.id and a.printed_m>=p.accepted)
      and not exists(select 1 from nexus_quality_private.recovery_jobs j where j.order_id=o.id)
      and public.dtf_can_see_order(o.id)
  ) x;
  return res;
end $$;

create or replace function public.dtf_print_overrun_answer(p_order uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare r text; o public.dtf_orders; acc numeric; out jsonb;
begin
  r := coalesce(public.dtf_my_role()::text,'');
  if auth.uid() is null or r not in ('admin','manager','printer') then raise exception 'غير مسموح'; end if;
  select * into o from public.dtf_orders where id=p_order for update;
  if o.id is null or not public.dtf_can_see_order(o.id) then raise exception 'الطلبية غير متاحة'; end if;
  if r='printer' and o.printer_id is distinct from auth.uid() then raise exception 'ليست طلبيتك'; end if;
  acc := (nexus_quality_private.production_progress(o.id)->>'accepted_m')::numeric;
  if acc is null or acc<=coalesce(o.billed_meters,0)+0.05 then return jsonb_build_object('ok',true,'changed',false); end if;
  if p_accept then
    perform public.dtf_printer_set_length(o.id, round(acc*100,1));
  end if;
  insert into public.dtf_print_overrun_answers(order_id,printed_m,answer,answered_by)
    values(o.id,acc,case when p_accept then 'confirmed' else 'dismissed' end,auth.uid())
    on conflict (order_id,printed_m) do update set answer=excluded.answer,answered_by=excluded.answered_by,answered_at=now();
  return jsonb_build_object('ok',true,'changed',p_accept,'billed_meters',case when p_accept then round(acc,3) else o.billed_meters end);
end $$;

revoke all on function public.dtf_print_overrun_pending() from public, anon;
revoke all on function public.dtf_print_overrun_answer(uuid,boolean) from public, anon;
grant execute on function public.dtf_print_overrun_pending() to authenticated;
grant execute on function public.dtf_print_overrun_answer(uuid,boolean) to authenticated;
notify pgrst,'reload schema';

-- 116 — Rejet / annulation d'une commande par l'admin, le gérant ou l'imprimeur, à toute étape jusqu'à « قيد الطباعة ».
-- Si l'annulation est demandée par le client pendant l'impression, il paie les mètres déjà imprimés,
-- à SON prix au mètre (prix spécial du service s'il existe, sinon normal). Annulation due à l'atelier : rien à payer.
-- Le montant reste dû (dette) tant qu'il n'est pas payé.

alter table public.dtf_orders
  add column if not exists cancel_fee numeric(12,2),
  add column if not exists cancel_by text,
  add column if not exists cancel_meters numeric(10,3),
  add column if not exists cancel_reason text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'dtf_orders_cancel_by_chk') then
    alter table public.dtf_orders add constraint dtf_orders_cancel_by_chk check (cancel_by is null or cancel_by in ('client','workshop'));
  end if;
end $$;

-- Mètres imprimés pour une commande : tirages enregistrés + tirage en cours (lecture en direct non encore enregistrée).
create or replace function public.dtf_order_printed_meters(p_order uuid)
returns numeric language sql stable security definer set search_path to 'public' as $$
  select round(
    coalesce((select sum(coalesce(nullif(r.deducted_m, 0), r.reported_m, 0)) from dtf_print_runs r
              where r.order_id = p_order and r.integrity_superseded_by is null and r.integrity_dismissed_at is null), 0)
  + coalesce((select sum(coalesce(l.printed_m, 0)) from dtf_machine_live l
              where l.tracked_order_id = p_order and l.activity in ('printing','paused') and l.read_at >= now() - interval '2 minutes'
                and not exists (select 1 from dtf_print_runs r where r.run_key = l.tracked_run_key)), 0), 3)
$$;

create or replace function public.dtf_order_cancel_allowed(o public.dtf_orders)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select o.status in ('new','in_design','ready_to_print','printing')
     and (dtf_is_staff_admin()
          or (dtf_my_role() = 'printer' and (o.printer_id is null or o.printer_id = auth.uid()
                                             or (o.machine_id is not null and dtf_industrial_machine_access(o.machine_id)))))
$$;

-- Aperçu affiché avant de confirmer : mètres imprimés, prix au mètre du client, montant.
create or replace function public.dtf_order_cancel_preview(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare o dtf_orders; m numeric; ppm numeric;
begin
  select * into o from dtf_orders where id = p_order;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if not dtf_order_cancel_allowed(o) then raise exception 'لا يمكن إلغاء هذه الطلبية في هذه المرحلة أو غير مسموح لك'; end if;
  m := dtf_order_printed_meters(p_order);
  select x.price_per_meter into ppm from dtf_price(100, o.client_id, coalesce(o.service_id, 'dtf')) x;
  return jsonb_build_object('status', o.status, 'printing', o.status = 'printing' or m > 0,
    'meters', m, 'price_per_meter', ppm, 'fee', round(coalesce(m, 0) * coalesce(ppm, 0)));
end $$;

-- p_by : 'client' (le client a demandé : il paie l'imprimé) ou 'workshop' (erreur / panne : rien à payer).
create or replace function public.dtf_order_cancel(p_order uuid, p_reason text, p_by text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare o dtf_orders; m numeric := 0; ppm numeric := 0; fee numeric := 0; started boolean; new_status dtf_order_status; label text;
begin
  if p_by not in ('client','workshop') then raise exception 'حدّد من طلب الإلغاء'; end if;
  if length(trim(coalesce(p_reason, ''))) not between 3 and 500 then raise exception 'اكتب سبب الإلغاء'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if not dtf_order_cancel_allowed(o) then raise exception 'لا يمكن إلغاء هذه الطلبية في هذه المرحلة أو غير مسموح لك'; end if;
  m := coalesce(dtf_order_printed_meters(p_order), 0);
  started := o.status = 'printing' or m > 0;
  if p_by = 'client' and m > 0 then
    select x.price_per_meter into ppm from dtf_price(100, o.client_id, coalesce(o.service_id, 'dtf')) x;
    fee := round(m * coalesce(ppm, 0));
  end if;
  new_status := case when started then 'cancelled'::dtf_order_status else 'rejected'::dtf_order_status end;
  label := case when started then 'أُلغيت' else 'رُفضت' end;
  update dtf_orders set
    status = new_status, needs_confirmation = false, reject_reason = trim(p_reason),
    cancel_by = p_by, cancel_reason = trim(p_reason), cancel_meters = m, cancel_fee = nullif(fee, 0),
    cancelled_at = now(), cancelled_by = auth.uid(),
    print_amount = case when fee > 0 then fee else 0 end, delivery_fee = 0,
    billed_meters = case when fee > 0 then m else billed_meters end
  where id = p_order;
  insert into dtf_order_events(order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), o.status, new_status,
          label || ' — ' || case p_by when 'client' then 'بطلب الزبون' else 'من الورشة' end || ' — ' || trim(p_reason)
          || case when fee > 0 then ' — مستحق: ' || fee || ' دج عن ' || m || ' م' else '' end);
  insert into dtf_notifications(user_id, order_id, title, body)
  values (o.client_id, p_order, label || ' طلبيتك MD' || o.code,
          trim(p_reason) || case when fee > 0 then ' — المبلغ المستحق عن ' || m || ' م المطبوعة: ' || fee || ' دج' else '' end);
  return jsonb_build_object('status', new_status, 'meters', m, 'price_per_meter', ppm, 'fee', fee);
end $$;

revoke all on function public.dtf_order_printed_meters(uuid) from public, anon;
revoke all on function public.dtf_order_cancel_allowed(public.dtf_orders) from public, anon;
revoke all on function public.dtf_order_cancel_preview(uuid) from public, anon;
revoke all on function public.dtf_order_cancel(uuid, text, text) from public, anon;
grant execute on function public.dtf_order_cancel_preview(uuid) to authenticated;
grant execute on function public.dtf_order_cancel(uuid, text, text) to authenticated;

-- Dette : une commande annulée avec un montant à payer compte comme une commande livrée.
do $mig$
declare f text; d text; n int;
begin
  foreach f in array array['public.dtf_client_detail(uuid)','public.dtf_clients_board(text)','public.dtf_client_pay_debt(uuid,numeric,text,text)'] loop
    begin
      d := pg_get_functiondef(f::regprocedure);
    exception when others then
      raise notice '116: % introuvable, ignorée', f; continue;
    end;
    n := (length(d) - length(replace(d, '.status = ''delivered''', ''))) / length('.status = ''delivered''');
    if n = 0 then continue; end if;
    d := regexp_replace(d, '([a-z])\.status = ''delivered''', '(\1.status = ''delivered'' or (\1.status = ''cancelled'' and coalesce(\1.cancel_fee,0) > 0))', 'g');
    execute d;
  end loop;
end $mig$;

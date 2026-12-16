-- 125 — Le poste imprimeur peut prendre une commande « à concevoir » (photos sans fichier prêt)
--
-- • Les commandes qui demandent une conception (order_kind = 'design' ou fichier renvoyé) apparaissent
--   chez les designers ET chez les imprimeurs dont une machine fait ce service.
-- • Le premier qui la prend la garde :
--     - designer  → « أنا أصممها » : comme avant, elle part ensuite dans la file commune d'impression ;
--     - imprimeur → « أنا أصممها وأطبعها » : elle reste chez lui (designer_id = printer_id = lui,
--       sur sa machine), puis passe « prête à imprimer » chez lui seul.
-- • Pas de confirmation client supplémentaire. L'imprimeur peut la rendre (« إرجاع ») : elle revient
--   dans la liste « à concevoir » et sa machine retrouve l'état d'avant.
-- • Celui qui a conçu le fichier n'a pas à le retélécharger depuis le serveur avant d'imprimer.
-- Rémunérations inchangées.

create or replace function public.dtf_claim_order(p_order uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare r dtf_role := dtf_my_role(); o dtf_orders; mid uuid; who text;
begin
  if r is distinct from 'designer' and r is distinct from 'printer' then raise exception 'خاص بالمصممين والطابعين'; end if;
  perform dtf_require_shift();
  if r = 'designer' then
    update dtf_orders set status = 'in_design', designer_id = auth.uid()
     where id = p_order and status = 'new' and designer_id is null and (order_kind = 'design' or return_reason is not null);
    if not found then raise exception 'أخذ مصمم آخر هذه الطلبية أو لم تعد متاحة'; end if;
    return;
  end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.status <> 'new' or o.designer_id is not null or not (o.order_kind = 'design' or o.return_reason is not null)
     or nexus_group_private.is_draft(o.id) then
    raise exception 'أخذها شخص آخر أو لم تعد متاحة للتصميم';
  end if;
  select id into mid from dtf_machines
   where active and assigned_operator_id = auth.uid() and dtf_machine_supports(id, o.service_id) and (o.machine_id is null or id = o.machine_id)
   order by (status in ('down','maintenance')), code limit 1;
  if mid is null then raise exception 'لا توجد آلة عندك تطبع هذه الخدمة'; end if;
  update dtf_orders set status = 'in_design', designer_id = auth.uid(), printer_id = auth.uid(),
         claimed_at = now(), claim_prev_machine = machine_id, machine_id = mid
   where id = p_order and status = 'new' and designer_id is null;
  if not found then raise exception 'أخذها شخص آخر قبلك'; end if;
  select split_part(full_name, ' ', 1) into who from dtf_profiles where id = auth.uid();
  update dtf_order_events set note = 'أصممها وأطبعها — ' || coalesce(who, 'الطابع') || ' · ' || coalesce((select name from dtf_machines where id = mid), '')
   where id = (select max(id) from dtf_order_events where order_id = p_order);
end $function$;

do $patch$
declare rx text; def text; n int; p record;
begin
  for p in select * from (values
    ('public.dtf_design_done(uuid,numeric)'::regprocedure,
      'printer_id = null, status = ''ready_to_print''',
      'printer_id = case when designer_id = printer_id then printer_id end, status = ''ready_to_print''', 1),
    ('public.dtf_design_file_publish(uuid,numeric,text)'::regprocedure,
      'set printer_id=null,status=''ready_to_print''',
      'set printer_id=case when designer_id=printer_id then printer_id end,status=''ready_to_print''', 1),
    ('public.dtf_release_order(uuid,text)'::regprocedure,
      'set status = ''new'', designer_id = null where',
      'set status = ''new'', designer_id = null, printer_id = case when printer_id = designer_id then null else printer_id end, machine_id = case when printer_id = designer_id then claim_prev_machine else machine_id end, claimed_at = case when printer_id = designer_id then null else claimed_at end, claim_prev_machine = case when printer_id = designer_id then null else claim_prev_machine end where', 1),
    ('public.dtf_can_see_order(uuid)'::regprocedure,
      '(dtf_my_role() = ''printer'' and ((o.status = ''ready_to_print''',
      '(dtf_my_role() = ''printer'' and ((o.status = ''new'' and o.designer_id is null and (o.order_kind = ''design'' or o.return_reason is not null) and not nexus_group_private.is_draft(o.id) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and dtf_machine_supports(m.id, o.service_id) and (o.machine_id is null or o.machine_id=m.id))) or (o.status = ''ready_to_print''', 1),
    ('public.dtf_work_orders()'::regprocedure,
      '(r = ''printer'' and ((o.status = ''ready_to_print''',
      '(r = ''printer'' and ((o.status = ''new'' and o.designer_id is null and (o.order_kind = ''design'' or o.return_reason is not null) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and dtf_machine_supports(m.id, o.service_id) and (o.machine_id is null or o.machine_id=m.id))) or (o.designer_id = auth.uid() and o.status = ''in_design'') or (o.status = ''ready_to_print''', 1),
    ('nexus_design_private.can_upload(uuid,text)'::regprocedure,
      '(public.dtf_my_role()=''designer'' and o.designer_id=auth.uid())',
      '(public.dtf_my_role()::text in (''designer'',''printer'') and o.designer_id=auth.uid())', 1),
    ('nexus_design_private.can_download(uuid)'::regprocedure,
      '(public.dtf_my_role()=''designer'' and o.designer_id=auth.uid())',
      '(public.dtf_my_role()::text in (''designer'',''printer'') and o.designer_id=auth.uid())', 1),
    ('nexus_design_private.order_guard()'::regprocedure,
      'if f.id is null or f.downloaded_at is null or (auth.uid() is distinct from f.download_actor and not public.dtf_is_staff_admin() and coalesce(auth.role(),'''')<>''service_role'') then',
      'if f.id is null or (f.actor is distinct from auth.uid() and (f.downloaded_at is null or (auth.uid() is distinct from f.download_actor and not public.dtf_is_staff_admin() and coalesce(auth.role(),'''')<>''service_role''))) then', 1),
    ('public.dtf_work_orders_confirmation()'::regprocedure,
      'f.downloaded_at is not null and f.download_actor=auth.uid()',
      '((f.downloaded_at is not null and f.download_actor=auth.uid()) or f.actor=auth.uid())', 1)
  ) v(fn, lit, rep, expected)
  loop
    rx := replace(regexp_replace(p.lit, '([.()+*?\[\]^$|{}\\])', '\\\1', 'g'), ' ', '\s+');
    def := pg_get_functiondef(p.fn);
    select count(*) into n from regexp_matches(def, rx, 'g');
    if n <> p.expected then raise exception 'Patch % : motif trouvé % fois au lieu de % — %', p.fn, n, p.expected, p.lit; end if;
    execute regexp_replace(def, rx, replace(p.rep, '\', '\\'), 'g');
  end loop;
end
$patch$;

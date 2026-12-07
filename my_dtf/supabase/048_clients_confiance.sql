-- Clients de confiance. Sur la branche actuelle, appliquer après 059_catalog_photos.sql.
-- Additif, aucune modification rétroactive des commandes, aucun changement d'enum.
alter table public.dtf_profiles add column if not exists trusted boolean not null default false,
 add column if not exists trusted_by uuid, add column if not exists trusted_at timestamptz;
alter table public.dtf_orders add column if not exists needs_confirmation boolean not null default false,
 add column if not exists confirmed_by uuid, add column if not exists confirmed_at timestamptz,
 add column if not exists confirm_note text;
create index if not exists dtf_orders_confirmation_idx on public.dtf_orders(created_at) where needs_confirmation;
-- Protect the audit fields against direct writes, while existing definer RPCs keep their permissions.
create or replace function public.dtf_trusted_profile_guard() returns trigger language plpgsql set search_path=public as $$
begin
 if tg_op='INSERT' then
  new.trusted:=false;new.trusted_by:=null;new.trusted_at:=null;
 elsif (new.trusted,new.trusted_by,new.trusted_at) is distinct from (old.trusted,old.trusted_by,old.trusted_at) then
  if current_user in ('anon','authenticated') or auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'خاص بالمدير والمسيّر';end if;
 end if;
 return new;
end $$;
create or replace trigger dtf_trusted_profile_guard before insert or update on public.dtf_profiles for each row execute function public.dtf_trusted_profile_guard();
create or replace function public.dtf_order_confirmation_guard() returns trigger language plpgsql set search_path=public as $$
begin
 if tg_op='INSERT' then
  new.needs_confirmation:=new.order_source<>'counter' and not coalesce((select trusted from dtf_profiles where id=new.client_id and role='client'),false);
  new.confirmed_by:=null;new.confirmed_at:=null;new.confirm_note:=null;
 else
  if current_user in ('anon','authenticated') and (new.needs_confirmation,new.confirmed_by,new.confirmed_at,new.confirm_note) is distinct from (old.needs_confirmation,old.confirmed_by,old.confirmed_at,old.confirm_note) then raise exception 'غير مسموح بتعديل التأكيد مباشرة';end if;
  if old.needs_confirmation then
   if old.status='ready_to_print' and new.status='new' then raise exception 'أكّد الطلبية أو ارفضها قبل إرجاعها للتصميم';end if;
   if new.status='rejected' and new.status is distinct from old.status and new.needs_confirmation then raise exception 'استعمل رفض الطلبية غير المؤكدة مع السبب';end if;
   if new.status='in_design' and (new.status is distinct from old.status or new.designer_id is distinct from old.designer_id) then raise exception 'هذه الطلبية تحتاج تأكيداً قبل التصميم';end if;
   if current_user in ('anon','authenticated') and new.status is distinct from old.status and new.status in ('printing','printed','ready_pickup','shipped','delivered') then raise exception 'هذه الطلبية تحتاج تأكيداً قبل الطباعة';end if;
  end if;
 end if;
 return new;
end $$;
create or replace trigger dtf_order_confirmation_guard before insert or update on public.dtf_orders for each row execute function public.dtf_order_confirmation_guard();
-- Patch the installed version, keeping signatures, ACLs and all existing checks.
do $patch$
declare s text; a text:='  select * into o from dtf_orders where id=p_order;'; b text:='  select * into o from dtf_orders where id=p_order for update;'; g text:='  if o.needs_confirmation then raise exception ''هذه الطلبية تحتاج تأكيداً قبل الطباعة''; end if;';
begin
 s:=pg_get_functiondef('public.dtf_start_printing(uuid,uuid)'::regprocedure);
 if position(g in s)=0 then
  if position(a in s)=0 then raise exception 'dtf_start_printing: version inattendue';end if;
  s:=replace(s,a,b||E'\n'||g);execute s;
 end if;
end $patch$;
-- A manual link must correspond to a genuinely observed job for a pending order.
-- Automatic live/finished telemetry functions and stock deduction remain unchanged.
do $patch$
declare s text; a text:='  st:=o.status;'; g text:='  if o.needs_confirmation and not exists(select 1 from public.dtf_machine_live l where l.machine_id=mid and l.printer_key=p_printer and l.job_name=p_job and l.activity in (''printing'',''paused'') and l.read_at>now()-interval ''2 minutes'') and not exists(select 1 from public.dtf_print_runs r where r.machine_id=mid and r.printer_key=p_printer and r.job_name=p_job and r.outcome in (''completed'',''cancelled'',''failed'') and (r.outcome=''completed'' or coalesce(r.reported_m,0)>0)) then raise exception ''هذه الطلبية تحتاج تأكيداً قبل الطباعة'';end if;';
begin
 s:=pg_get_functiondef('public.dtf_printexp_link(text,text,uuid)'::regprocedure);
 if position(g in s)=0 then
  if position(a in s)=0 then raise exception 'dtf_printexp_link: version inattendue';end if;
  s:=replace(s,a,a||E'\n'||g);execute s;
 end if;
end $patch$;
-- The measured path calls dtf_start_printing in the same transaction: its length update rolls back on refusal.
-- The claim/assignment paths are also protected by the BEFORE UPDATE trigger, including concurrent calls.
create or replace function public.dtf_set_client_trusted(p_client uuid,p_trusted boolean) returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) or p_trusted is null then raise exception 'خاص بالمدير والمسيّر';end if;
 update dtf_profiles set trusted=p_trusted,trusted_by=auth.uid(),trusted_at=now() where id=p_client and role='client';
 if not found then raise exception 'زبون غير موجود';end if;
end $$;
create or replace function public.dtf_confirmation_allowed(p_order uuid) returns boolean language sql stable security definer set search_path=public as $$
 select auth.uid() is not null and coalesce(exists(select 1 from dtf_orders o where o.id=p_order and o.needs_confirmation and o.order_source<>'counter' and o.status not in ('cancelled','rejected','delivered')
 and (dtf_my_role() in ('admin','manager') or ((dtf_my_role()='printer' and o.order_kind='ready') or (dtf_my_role()='designer' and o.order_kind='design')) and dtf_can_see_order(o.id))),false)
$$;
create or replace function public.dtf_confirm_order(p_order uuid,p_note text default null) returns void language plpgsql security definer set search_path=public as $$
declare o dtf_orders;
begin
 if not dtf_confirmation_allowed(p_order) then raise exception 'غير مسموح أو الطلبية لا تحتاج تأكيداً';end if;
 perform dtf_require_shift();
 select * into o from dtf_orders where id=p_order for update;
 if not o.needs_confirmation or not dtf_confirmation_allowed(p_order) then raise exception 'تمت معالجة الطلبية';end if;
 if not exists(select 1 from dtf_order_images where order_id=p_order) then raise exception 'انتظر رفع ملفات الطلبية أولاً';end if;
 if length(coalesce(p_note,''))>1000 then raise exception 'الملاحظة طويلة جداً';end if;
 update dtf_orders set needs_confirmation=false,confirmed_by=auth.uid(),confirmed_at=now(),confirm_note=nullif(trim(coalesce(p_note,'')),'') where id=p_order;
 insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) values(p_order,auth.uid(),o.status,o.status,'تم تأكيد الطلبية' || coalesce(' — '||nullif(trim(p_note),''),''));
 insert into dtf_notifications(user_id,order_id,title,body) values(o.client_id,p_order,'تم تأكيد طلبيتك MD'||o.code,'تم تأكيد الطلبية من الورشة');
end $$;
create or replace function public.dtf_reject_unconfirmed(p_order uuid,p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare o dtf_orders;
begin
 if not dtf_confirmation_allowed(p_order) then raise exception 'غير مسموح أو الطلبية لا تحتاج تأكيداً';end if;
 if length(trim(coalesce(p_reason,''))) not between 1 and 1000 then raise exception 'اكتب سبب الرفض';end if;
 perform dtf_require_shift();
 select * into o from dtf_orders where id=p_order for update;
 if not o.needs_confirmation or not dtf_confirmation_allowed(p_order) or o.status not in ('new','ready_to_print') then raise exception 'لا يمكن رفض طلبية بدأت طباعتها';end if;
 update dtf_orders set needs_confirmation=false,status='rejected',reject_reason=trim(p_reason),confirm_note=trim(p_reason) where id=p_order;
 insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) values(p_order,auth.uid(),o.status,'rejected','رُفضت قبل التأكيد — '||trim(p_reason));
 insert into dtf_notifications(user_id,order_id,title,body) values(o.client_id,p_order,'رُفضت طلبيتك MD'||o.code,trim(p_reason));
end $$;
-- Keep dtf_work_orders() unchanged: the new JSON endpoint extends its already-scoped rows.
create or replace function public.dtf_confirmation_info(p_order uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager','printer','designer'),false) or not dtf_can_see_order(p_order) then raise exception 'غير مسموح';end if;
 return (select jsonb_build_object('needs_confirmation',o.needs_confirmation,'confirmed_by',o.confirmed_by,'confirmed_at',o.confirmed_at,'confirm_note',o.confirm_note,
 'confirmed_name',(select full_name from dtf_profiles where id=o.confirmed_by),'trusted',p.trusted,'service_id',o.service_id,
 'can_confirm',dtf_confirmation_allowed(o.id),'client_phone',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then p.phone end,
 'client_name',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then p.full_name else split_part(p.full_name,' ',1) end,
 'client_code',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then p.client_code end,
 'confirmation_total',case when dtf_confirmation_allowed(o.id) or dtf_is_staff_admin() then coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0) end)
 from dtf_orders o join dtf_profiles p on p.id=o.client_id where o.id=p_order);
end $$;
create or replace function public.dtf_work_orders_confirmation() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or dtf_my_role() is null or dtf_my_role()='client' then raise exception 'غير مسموح';end if;
 if dtf_my_role() not in ('admin','manager','designer','printer') then return coalesce((select jsonb_agg(to_jsonb(w)) from dtf_work_orders() w),'[]'::jsonb);end if;
 return coalesce((select jsonb_agg(to_jsonb(w)||dtf_confirmation_info(w.id)) from dtf_work_orders() w),'[]'::jsonb);
end $$;
create or replace function public.dtf_orders_to_confirm() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'غير مسموح';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'code',o.code,'status',o.status,'order_kind',o.order_kind,'billed_meters',o.billed_meters,'client_note',o.client_note,'created_at',o.created_at)||dtf_confirmation_info(o.id) order by o.created_at) from dtf_orders o where o.needs_confirmation and o.status not in ('rejected','cancelled','delivered')),'[]'::jsonb);
end $$;
create or replace function public.dtf_trusted_clients() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'غير مسموح';end if;
 return coalesce((select jsonb_agg(id) from dtf_profiles where role='client' and trusted),'[]'::jsonb);
end $$;
-- One alert per actual recorded run, never impede the physical-print accounting or machine association.
create table if not exists public.dtf_unconfirmed_print_alerts(run_id uuid primary key,order_id uuid not null,created_at timestamptz not null default now());
alter table public.dtf_unconfirmed_print_alerts enable row level security;
revoke all on public.dtf_unconfirmed_print_alerts from public,anon,authenticated;
create or replace function public.dtf_unconfirmed_print_alert() returns trigger language plpgsql security definer set search_path=public as $$
declare o dtf_orders; oid uuid;
begin
 if new.outcome not in ('completed','cancelled','failed') or (new.outcome<>'completed' and coalesce(new.reported_m,0)<=0) then return null;end if;
 oid:=coalesce(new.order_id,dtf_job_order(new.printer_key,new.job_name));
 if oid is null then return null;end if;
 select * into o from dtf_orders where id=oid and needs_confirmation;
 if not found then return null;end if;
 insert into dtf_unconfirmed_print_alerts(run_id,order_id) values(new.id,o.id) on conflict do nothing;
 if found then
  insert into dtf_notifications(user_id,order_id,title,body) select id,o.id,'طُبعت طلبية غير مؤكدة MD'||o.code,'سُجّلت قراءة PrintExp — راجع تأكيد الزبون' from dtf_profiles where active and role in ('admin','manager');
 end if;
 return null;
exception when others then raise warning 'Unconfirmed print alert: %',sqlerrm;return null;
end $$;
create or replace trigger zz_dtf_unconfirmed_print_alert after insert or update of order_id on public.dtf_print_runs for each row execute function public.dtf_unconfirmed_print_alert();
revoke all on function public.dtf_trusted_profile_guard(),public.dtf_order_confirmation_guard(),public.dtf_unconfirmed_print_alert(),public.dtf_confirmation_allowed(uuid),public.dtf_set_client_trusted(uuid,boolean),public.dtf_confirm_order(uuid,text),public.dtf_reject_unconfirmed(uuid,text),public.dtf_confirmation_info(uuid),public.dtf_work_orders_confirmation(),public.dtf_orders_to_confirm(),public.dtf_trusted_clients() from public,anon,authenticated;
grant execute on function public.dtf_set_client_trusted(uuid,boolean),public.dtf_confirm_order(uuid,text),public.dtf_reject_unconfirmed(uuid,text),public.dtf_confirmation_info(uuid),public.dtf_work_orders_confirmation(),public.dtf_orders_to_confirm(),public.dtf_trusted_clients() to authenticated;
notify pgrst,'reload schema';

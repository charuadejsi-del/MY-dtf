-- Granular action restrictions. Existing role/row permissions remain mandatory.
-- No visibility guarantees are claimed by these action switches.
create schema nexus_access_private;
revoke all on schema nexus_access_private from public,anon,authenticated;
create table nexus_access_private.catalog(key text primary key,label text not null);
insert into nexus_access_private.catalog values
('confirm_order','تأكيد الطلبيات'),
('reject_order','رفض الطلبيات'),
('assign_order','توزيع الطلبيات على المصممين'),
('shipment_create','إنشاء الشحنات عبر الناقل'),
('courier_assign','إسناد الطلبية للموزع'),
('trust_edit','تعديل حالة الزبون المميز'),
('special_price_edit','تعديل السعر الخاص للزبون'),
('debt_payment','تسجيل تسديد ديون الزبائن'),
('counter_payment','تسجيل دفعات الكونتوار'),
('press_receive','استلام الطلبيات في محطة الضغط'),
('press_record','تسجيل إنجاز الضغط');
create table nexus_access_private.overrides(user_id uuid not null references public.dtf_profiles(id),key text not null references nexus_access_private.catalog(key),allowed boolean not null,updated_by uuid not null,updated_at timestamptz not null default now(),primary key(user_id,key));
create table nexus_access_private.audit(id bigint generated always as identity primary key,user_id uuid not null,actor uuid not null,old_values jsonb not null,new_values jsonb not null,at timestamptz not null default now());
alter table nexus_access_private.catalog enable row level security;
alter table nexus_access_private.overrides enable row level security;
alter table nexus_access_private.audit enable row level security;
revoke all on all tables in schema nexus_access_private from public,anon,authenticated;
create function nexus_access_private.allowed(u uuid,k text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select case when p.role::text='admin' then true when p.role::text='client' then false else coalesce((select allowed from nexus_access_private.overrides a where a.user_id=u and a.key=k),true) end from public.dtf_profiles p where p.id=u and p.active),false)
 and exists(select 1 from nexus_access_private.catalog where key=k)
$$;
create function nexus_access_private.require_for(u uuid,k text) returns void language plpgsql security definer set search_path='' as $$
begin if not nexus_access_private.allowed(u,k) then raise exception 'الصلاحية غير متاحة لهذا الحساب';end if;end$$;
create function public.dtf_my_action_permissions() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(key,nexus_access_private.allowed(auth.uid(),key)),'{}'::jsonb) from nexus_access_private.catalog
$$;
create function public.dtf_staff_action_permissions(p_worker uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'غير مسموح';end if;
 if not exists(select 1 from public.dtf_profiles where id=p_worker and role::text not in ('admin','client')) then raise exception 'عامل غير موجود';end if;
 return coalesce((select jsonb_object_agg(c.key,jsonb_build_object('label',c.label,'allowed',coalesce(o.allowed,true))) from nexus_access_private.catalog c left join nexus_access_private.overrides o on o.key=c.key and o.user_id=p_worker),'{}'::jsonb);
end$$;
create function public.dtf_set_staff_action_permissions(p_worker uuid,p_values jsonb) returns void language plpgsql security definer set search_path='' as $$
declare before jsonb;
begin
 if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'غير مسموح';end if;
 perform 1 from public.dtf_profiles where id=p_worker and role::text not in ('admin','client') for update;
 if not found or p_values is null or jsonb_typeof(p_values)<>'object' or exists(select 1 from jsonb_each(p_values) x where jsonb_typeof(x.value)<>'boolean' or not exists(select 1 from nexus_access_private.catalog c where c.key=x.key)) then raise exception 'صلاحيات غير صالحة';end if;
 before:=public.dtf_staff_action_permissions(p_worker);
 insert into nexus_access_private.overrides(user_id,key,allowed,updated_by) select p_worker,key,(value#>>'{}')::boolean,auth.uid() from jsonb_each(p_values) on conflict(user_id,key) do update set allowed=excluded.allowed,updated_by=excluded.updated_by,updated_at=now();
 insert into nexus_access_private.audit(user_id,actor,old_values,new_values) values(p_worker,auth.uid(),before,public.dtf_staff_action_permissions(p_worker));
end$$;
-- Install guards into the live PL/pgSQL definitions, preserving their original
-- signatures, role checks, order-state checks, grants, and implementation.
do $$
declare item record;f regprocedure;definition text;guard text;changed text;
begin
 for item in select * from (values
  ('dtf_confirm_order(uuid,text)','confirm_order',false),
  ('dtf_reject_unconfirmed(uuid,text)','reject_order',false),
  ('dtf_reject_order(uuid,text)','reject_order',false),
  ('dtf_assign_designer(uuid,uuid)','assign_order',false),
  ('dtf_ship_create_claim(uuid,uuid,uuid)','shipment_create',true),
  ('dtf_courier_assign(uuid,uuid)','courier_assign',false),
  ('dtf_set_client_trusted(uuid,boolean)','trust_edit',false),
  ('dtf_reset_client_trust_auto(uuid)','trust_edit',false),
  ('dtf_set_client_price(uuid,numeric)','special_price_edit',false),
  ('dtf_client_pay_debt(uuid,numeric,text,text)','debt_payment',false),
  ('dtf_counter_pay(uuid,numeric,text,text)','counter_payment',false),
  ('dtf_press_receive(uuid)','press_receive',false),
  ('dtf_press_record(uuid,uuid,jsonb,boolean,integer)','press_record',false)
 ) v(signature,permission,service_actor)
 loop
  f:=to_regprocedure('public.'||item.signature);
  if f is null then
   -- Disposable legacy fixtures do not contain every historical RPC.
   if current_database()='manual_test' then continue;else raise exception 'Missing protected RPC %',item.signature;end if;
  end if;
  if not exists(select 1 from pg_proc p join pg_language l on l.oid=p.prolang where p.oid=f and l.lanname='plpgsql') then raise exception 'Unexpected RPC language %',item.signature;end if;
  definition:=pg_get_functiondef(f);
  guard:=format(E'begin\n perform nexus_access_private.require_for(%s,%L);',case when item.service_actor then 'p_actor' else 'auth.uid()' end,item.permission);
  changed:=regexp_replace(definition,'\mbegin\M',guard,'i');
  if changed=definition then raise exception 'Cannot protect RPC %',item.signature;end if;
  execute changed;
 end loop;
end$$;
revoke all on all functions in schema nexus_access_private from public,anon,authenticated;
revoke all on function public.dtf_my_action_permissions(),public.dtf_staff_action_permissions(uuid),public.dtf_set_staff_action_permissions(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.dtf_my_action_permissions(),public.dtf_staff_action_permissions(uuid),public.dtf_set_staff_action_permissions(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';

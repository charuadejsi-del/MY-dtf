-- Treasury X: link cash receipts, source reconciliation, and protect the old cashbox.
create or replace function nexus_treasury_private.role_check(admin_only boolean default false) returns text
language plpgsql stable security definer set search_path='' as $$
declare r text:=public.dtf_my_role()::text;
begin
 if auth.uid() is null or r is null or (admin_only and r<>'admin') or r not in ('admin','counter','manager') then
 raise exception 'غير مسموح' using errcode='42501';end if;
 return case when r='manager' then 'counter' else r end;
end$$;
create table nexus_treasury_private.pending(
 kind text not null check(kind in ('supplier','supplier_purchase','courier')), source_id bigint not null,
 amount bigint not null check(amount>0), actor uuid not null, at timestamptz not null default clock_timestamp(),
 note text, method text check(method in ('cash','transfer','other')), account text references nexus_treasury_private.accounts(code),
 resolved_at timestamptz,resolved_by uuid,request uuid unique,
 primary key(kind,source_id),check(method is distinct from 'cash' or account is not null)
);
alter table nexus_treasury_private.pending enable row level security;
revoke all on nexus_treasury_private.pending from public,anon,authenticated;
-- Serialize even before activation, to make the cutover race-free for these sources.
create function nexus_treasury_private.capture_source() returns trigger
language plpgsql security definer set search_path='' as $$
declare r text;v bigint;k text;actor_id uuid;
begin
 perform nexus_treasury_private.lock_ledger();
 if not exists(select 1 from nexus_treasury_private.config) then return new;end if;
 if tg_table_name='dtf_payments' then
  if new.method is distinct from 'cash' then return new;end if;
  select role::text into r from public.dtf_profiles where id=new.received_by;
  if r not in ('admin','manager','counter') or r is null then return new;end if;
  if new.received_by is distinct from auth.uid() then raise exception 'مسؤول الدفع غير مطابق';end if;
  perform nexus_treasury_private.role_check();perform nexus_treasury_private.require_drawer();
  v:=round(new.amount*100)::bigint;
  perform nexus_treasury_private.post(gen_random_uuid(),'customer',null,'reception',v,'دفعة زبون #'||new.id,null,'customer:'||new.id);
 else
  k:=case tg_table_name when 'dtf_supplier_payments' then 'supplier' when 'dtf_supplier_purchases' then 'supplier_purchase' else 'courier' end;
  if k='supplier_purchase' then v:=round(coalesce(new.paid_now,0)*100)::bigint;if v=0 then return new;end if;
  else v:=round(new.amount*100)::bigint;end if;
  if k in ('supplier','supplier_purchase') then actor_id:=new.created_by;else actor_id:=new.received_by;end if;
  if actor_id is distinct from auth.uid() then raise exception 'مسؤول الدفع غير مطابق';end if;
  perform nexus_treasury_private.role_check();
  insert into nexus_treasury_private.pending(kind,source_id,amount,actor,note) values(k,new.id,v,actor_id,new.note);
 end if;
 return new;
end$$;
create trigger nexus_treasury_capture_customer after insert on public.dtf_payments for each row execute function nexus_treasury_private.capture_source();
create trigger nexus_treasury_capture_supplier after insert on public.dtf_supplier_payments for each row execute function nexus_treasury_private.capture_source();
create trigger nexus_treasury_capture_purchase after insert on public.dtf_supplier_purchases for each row execute function nexus_treasury_private.capture_source();
create trigger nexus_treasury_capture_courier after insert on public.dtf_courier_settlements for each row execute function nexus_treasury_private.capture_source();
create function public.dtf_treasury_resolve(p_kind text,p_source_id bigint,p_method text,p_account text,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s nexus_treasury_private.pending;j jsonb;
begin
 perform nexus_treasury_private.role_check(true);perform nexus_treasury_private.lock_ledger();perform nexus_treasury_private.require_ready();
 if p_request is null or p_method is null or p_method not in ('cash','transfer','other') or (p_method='cash') is distinct from (p_account is not null) then raise exception 'حدد طريقة الدفع ومصدره أو وجهته';end if;
 select * into s from nexus_treasury_private.pending where kind=p_kind and source_id=p_source_id;
 if not found then raise exception 'المصدر غير موجود';end if;
 if s.resolved_at is not null then
  if (s.request,s.method,s.account,s.resolved_by) is distinct from (p_request,p_method,p_account,auth.uid()) then raise exception 'تمت التسوية مسبقاً';end if;
  return to_jsonb(s);
 end if;
 if p_method='cash' then
  if p_account='reception' then perform nexus_treasury_private.require_drawer();end if;
  j:=nexus_treasury_private.post(p_request,case when p_kind='supplier_purchase' then 'supplier' else p_kind end,case when p_kind in ('supplier','supplier_purchase') then p_account end,case when p_kind='courier' then p_account end,s.amount,case p_kind when 'supplier' then 'تسديد مورد #' when 'supplier_purchase' then 'شراء من مورد #' else 'تحصيل موزع #' end||s.source_id,null,p_kind||':'||s.source_id);
 end if;
 update nexus_treasury_private.pending set method=p_method,account=p_account,request=p_request,resolved_at=clock_timestamp(),resolved_by=auth.uid() where kind=p_kind and source_id=p_source_id returning * into s;
 return to_jsonb(s);
end$$;
-- Prevent changes to linked financial records, including deleting an order via cascade.
create function nexus_treasury_private.protect_source() returns trigger
language plpgsql security definer set search_path='' as $$
declare k text;
begin
 k:=case tg_table_name when 'dtf_payments' then 'customer' when 'dtf_supplier_payments' then 'supplier' when 'dtf_supplier_purchases' then 'supplier_purchase' else 'courier' end;
 if exists(select 1 from nexus_treasury_private.journal where source_ref=k||':'||old.id) or exists(select 1 from nexus_treasury_private.pending where kind=k and source_id=old.id) then
 raise exception 'عملية مالية مرتبطة بالخزينة؛ لا يمكن تعديلها أو حذفها مباشرة';end if;
 if tg_op='DELETE' then return old;end if;return new;
end$$;
create trigger nexus_treasury_protect_customer before update or delete on public.dtf_payments for each row execute function nexus_treasury_private.protect_source();
create trigger nexus_treasury_protect_supplier before update or delete on public.dtf_supplier_payments for each row execute function nexus_treasury_private.protect_source();
create trigger nexus_treasury_protect_purchase before update or delete on public.dtf_supplier_purchases for each row execute function nexus_treasury_private.protect_source();
create trigger nexus_treasury_protect_courier before update or delete on public.dtf_courier_settlements for each row execute function nexus_treasury_private.protect_source();
create function nexus_treasury_private.legacy_readonly() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform nexus_treasury_private.lock_ledger();
 if exists(select 1 from nexus_treasury_private.config) then raise exception 'الصندوق القديم للأرشيف فقط بعد تفعيل الخزائن الثلاث';end if;
 if tg_op='DELETE' then return old;end if;return new;
end$$;
create trigger nexus_treasury_legacy_open before insert or update or delete on nexus_cash_private.opening for each row execute function nexus_treasury_private.legacy_readonly();
create trigger nexus_treasury_legacy_manual before insert or update or delete on nexus_cash_private.manual for each row execute function nexus_treasury_private.legacy_readonly();
create trigger nexus_treasury_legacy_classified before insert or update or delete on nexus_cash_private.classified for each row execute function nexus_treasury_private.legacy_readonly();
-- Prevent closing the drawer while any new source still lacks its actual cash allocation.
create function nexus_treasury_private.close_check() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.closed_at is null and new.closed_at is not null and exists(select 1 from nexus_treasury_private.pending where resolved_at is null) then
 raise exception 'سوّ عمليات الموردين والموزعين المعلقة قبل الإغلاق';end if;
 return new;
end$$;
create trigger nexus_treasury_close_check before update on nexus_treasury_private.sessions for each row execute function nexus_treasury_private.close_check();
create function public.dtf_treasury_pending() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r text;n bigint;items jsonb;
begin
 r:=nexus_treasury_private.role_check();
 select count(*) into n from nexus_treasury_private.pending where resolved_at is null;
 if r='admin' then select coalesce(jsonb_agg(to_jsonb(q) order by at desc),'[]'::jsonb) into items from (select * from nexus_treasury_private.pending where resolved_at is null order by at desc limit 100)q;else items:='[]'::jsonb;end if;
 return jsonb_build_object('count',n,'items',items);
end$$;
revoke all on function nexus_treasury_private.capture_source(),nexus_treasury_private.protect_source(),nexus_treasury_private.legacy_readonly(),nexus_treasury_private.close_check() from public,anon,authenticated;
revoke all on function public.dtf_treasury_resolve(text,bigint,text,text,uuid),public.dtf_treasury_pending() from public,anon,authenticated;
grant execute on function public.dtf_treasury_resolve(text,bigint,text,text,uuid),public.dtf_treasury_pending() to authenticated;
notify pgrst,'reload schema';

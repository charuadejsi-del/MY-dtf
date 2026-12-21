-- Typed primary rolls, using the existing supplier and treasury ledgers.
-- Existing rolls, stock movements, PrintExp ingestion and cost rules are unchanged.
alter table public.dtf_rolls add column if not exists material_code text check(material_code in ('dtf-film','uv-a','sub-paper'));
create table nexus_materials_private.roll_purchases(
 request_id uuid primary key,actor uuid not null,payload jsonb not null,
 purchase_id bigint not null unique references public.dtf_supplier_purchases(id),
 material text not null,method text not null,account text,reference text,due date,
 result jsonb not null,created_at timestamptz not null default now()
);
alter table nexus_materials_private.roll_purchases enable row level security;
revoke all on nexus_materials_private.roll_purchases from public,anon,authenticated;
create or replace function nexus_materials_private.roll_service(p_material text) returns text
language sql immutable set search_path='' as $$
 select case p_material when 'dtf-film' then 'dtf' when 'uv-a' then 'uvdtf' when 'sub-paper' then 'sublimation8ib' end
$$;
create function nexus_materials_private.roll_mount_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.material_code is not null and new.status='active' and not exists(
 select 1 from public.dtf_machines m where m.id=new.machine_id and m.service_id=nexus_materials_private.roll_service(new.material_code)
 ) then raise exception 'الرولو لا يتوافق مع نوع الآلة';end if;
 return new;
end$$;
create trigger nexus_typed_roll_mount before insert or update of status,machine_id,material_code on public.dtf_rolls for each row execute function nexus_materials_private.roll_mount_guard();
create or replace function public.dtf_activate_roll(p_machine uuid,p_roll uuid default null) returns public.dtf_rolls
language plpgsql security definer set search_path='public' as $$
declare r dtf_rolls;mname text;svc text;rid uuid;
begin
 if dtf_my_role() is null or dtf_my_role() not in ('admin','manager','printer') then raise exception 'غير مسموح';end if;
 perform dtf_require_shift();perform dtf_industrial_require_machine(p_machine);
 select name,service_id into mname,svc from dtf_machines where id=p_machine and active for update;
 if mname is null then raise exception 'اختر الآلة';end if;
 select id into rid from dtf_rolls where status='stock' and (p_roll is null or id=p_roll)
 and (material_code is null or nexus_materials_private.roll_service(material_code)=svc)
 order by purchased_at,code limit 1 for update;
 if rid is null then raise exception 'لا يوجد رولو متوافق في المخزون';end if;
 update dtf_rolls set status='finished',finished_at=now() where status='active' and machine_id=p_machine;
 update dtf_rolls set status='active',activated_at=now(),machine_id=p_machine where id=rid and status='stock' returning * into r;
 if r.id is null then raise exception 'لا يوجد رولو في المخزون';end if;
 insert into dtf_machine_events(machine_id,kind,note,actor_id) values(p_machine,'roll','تركيب الرولو رقم '||r.code,auth.uid());
 return r;
end$$;
create function public.dtf_material_roll_purchase(p_request uuid,p_supplier uuid,p_material text,p_count integer,p_length numeric,p_price numeric,p_method text,p_paid numeric,p_account text,p_reference text,p_due date,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.dtf_suppliers; old nexus_materials_private.roll_purchases; payload jsonb; v_total numeric;v_paid numeric;sid bigint;res jsonb; n text;
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 perform public.dtf_require_shift();
 if p_request is null or p_supplier is null or p_material is null or p_material not in ('dtf-film','uv-a','sub-paper') or p_count is null or p_count not between 1 and 200 or p_length is null or p_length not between 0.01 and 10000 or p_price is null or p_price not between 0.01 and 10000000 or p_method is null or p_method not in ('cash','credit','cheque','transfer','partial') then raise exception 'تحقق من بيانات الشراء';end if;
 if p_length<>round(p_length,2) or p_price<>round(p_price,2) then raise exception 'استعمل منزلتين عشريتين';end if;
 v_total:=round(p_count*p_price,2);v_paid:=case when p_method in ('credit','cheque') then 0 when p_method='partial' then round(p_paid,2) else v_total end;
 if v_paid is null or v_paid<0 or v_paid>v_total or (p_method='partial' and (v_paid<=0 or v_paid>=v_total)) then raise exception 'مبلغ الدفع غير صحيح';end if;
 if v_paid>0 and (public.dtf_my_role()<>'admin' or p_account is null) then raise exception 'الدفع من الخزينة خاص بالمدير؛ اختر مصدر الأموال';end if;
 if (v_paid=0 and p_account is not null) or (p_method='cheque' and (nullif(trim(p_reference),'') is null or p_due is null)) or (p_method='transfer' and nullif(trim(p_reference),'') is null) then raise exception 'تحقق من مرجع الدفع والمصدر';end if;
 if length(coalesce(p_note,''))>300 or length(coalesce(p_reference,''))>100 then raise exception 'الملاحظة أو المرجع طويل';end if;
 payload:=jsonb_build_object('supplier',p_supplier,'material',p_material,'count',p_count,'length',p_length,'price',p_price,'method',p_method,'paid',v_paid,'account',p_account,'reference',p_reference,'due',p_due,'note',p_note);
 perform nexus_treasury_private.lock_ledger();
 select * into old from nexus_materials_private.roll_purchases where request_id=p_request;
 if found then if old.actor<>auth.uid() or old.payload<>payload then raise exception 'رقم العملية مستخدم';end if;return old.result;end if;
 select * into s from public.dtf_suppliers where id=p_supplier and active for update;
 if not found or not exists(select 1 from nexus_materials_private.supplier_catalog where supplier_id=p_supplier and material=p_material) then raise exception 'المورد لا يبيع هذه المادة';end if;
 if v_paid>0 then perform nexus_treasury_private.require_ready();end if;
 n:=concat_ws(' · ',nullif(trim(p_note),''),p_material,p_method,nullif(trim(p_reference),''),p_due::text);
 insert into public.dtf_supplier_purchases(supplier_id,kind,label,qty,length_m,total,paid_now,note,created_by)
 values(p_supplier,'film',p_material,p_count,p_length,v_total,v_paid,n,auth.uid()) returning id into sid;
 insert into public.dtf_rolls(length_m,remaining_m,unit_price,supplier,note,created_by,material_code)
 select p_length,p_length,p_price,s.name,n,auth.uid(),p_material from generate_series(1,p_count);
 -- A versement funded from a physical cash box is a cash withdrawal in the
 -- existing treasury; the actual payment mode and transfer reference are retained.
 if v_paid>0 then perform public.dtf_treasury_resolve('supplier_purchase',sid,'cash',p_account,p_request);end if;
 res:=jsonb_build_object('purchase_id',sid,'total',v_total,'paid',v_paid,'debt',public.dtf_supplier_debt(p_supplier),'quantity_m',p_count*p_length,'method',p_method);
 insert into nexus_materials_private.roll_purchases(request_id,actor,payload,purchase_id,material,method,account,reference,due,result)
 values(p_request,auth.uid(),payload,sid,p_material,p_method,p_account,p_reference,p_due,res);
 return res;
end$$;
revoke all on function nexus_materials_private.roll_mount_guard(),nexus_materials_private.roll_service(text) from public,anon,authenticated;
revoke all on function public.dtf_material_roll_purchase(uuid,uuid,text,integer,numeric,numeric,text,numeric,text,text,date,text) from public,anon,authenticated;
grant execute on function public.dtf_material_roll_purchase(uuid,uuid,text,integer,numeric,numeric,text,numeric,text,text,date,text) to authenticated;
notify pgrst,'reload schema';

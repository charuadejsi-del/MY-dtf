-- Separate physical reserve. A withdrawal is a measured issue to a machine,
-- not an automatic PrintExp consumption event; legacy stock remains untouched.
create table nexus_materials_private.reserve(
 material text primary key check(material in ('dtf-ink','dtf-powder','uv-b','uv-ink','uv-varnish','sub-ink')),
 quantity numeric not null default 0 check(quantity>=0),
 value_dzd numeric not null default 0 check(value_dzd>=0),
 updated_at timestamptz not null default now()
);
insert into nexus_materials_private.reserve(material) values('dtf-ink'),('dtf-powder'),('uv-b'),('uv-ink'),('uv-varnish'),('sub-ink');
create table nexus_materials_private.reserve_issues(
 request_id uuid primary key,actor uuid not null,material text not null references nexus_materials_private.reserve(material),
 machine_id uuid not null references public.dtf_machines(id),quantity numeric not null check(quantity>0),
 value_dzd numeric not null check(value_dzd>=0),note text not null,created_at timestamptz not null default now()
);
alter table nexus_materials_private.reserve enable row level security;
alter table nexus_materials_private.reserve_issues enable row level security;
revoke all on nexus_materials_private.reserve,nexus_materials_private.reserve_issues from public,anon,authenticated;
create function nexus_materials_private.reserve_service(p_material text) returns text
language sql immutable set search_path='' as $$
 select case p_material when 'dtf-ink' then 'dtf' when 'dtf-powder' then 'dtf' when 'uv-b' then 'uvdtf' when 'uv-ink' then 'uvdtf' when 'uv-varnish' then 'uvdtf' when 'sub-ink' then 'sublimation8ib' end
$$;
create function public.dtf_material_reserve_purchase(p_request uuid,p_supplier uuid,p_material text,p_count integer,p_length numeric,p_price numeric,p_method text,p_paid numeric,p_account text,p_reference text,p_due date,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.dtf_suppliers; old nexus_materials_private.roll_purchases; payload jsonb; v_total numeric;v_paid numeric;v_qty numeric;sid bigint;res jsonb; n text;
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 perform public.dtf_require_shift();
 if p_request is null or p_supplier is null or nexus_materials_private.reserve_service(p_material) is null or p_count is null or p_count not between 1 and 200 or p_length is null or p_length not between 0.001 and 10000 or p_price is null or p_price not between 0.01 and 10000000 or p_method is null or p_method not in ('cash','credit','cheque','transfer','partial') then raise exception 'تحقق من بيانات الشراء';end if;
 if p_length<>round(p_length,3) or p_price<>round(p_price,2) then raise exception 'تحقق من الدقة';end if;
 v_qty:=p_count*p_length;v_total:=round(p_count*p_price,2);
 v_paid:=case when p_method in ('credit','cheque') then 0 when p_method='partial' then round(p_paid,2) else v_total end;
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
 values(p_supplier,'other',p_material,v_qty,null,v_total,v_paid,n,auth.uid()) returning id into sid;
 update nexus_materials_private.reserve set quantity=quantity+v_qty,value_dzd=value_dzd+v_total,updated_at=now() where material=p_material;
 if v_paid>0 then perform public.dtf_treasury_resolve('supplier_purchase',sid,'cash',p_account,p_request);end if;
 res:=jsonb_build_object('purchase_id',sid,'total',v_total,'paid',v_paid,'debt',public.dtf_supplier_debt(p_supplier),'quantity',v_qty,'method',p_method);
 insert into nexus_materials_private.roll_purchases(request_id,actor,payload,purchase_id,material,method,account,reference,due,result)
 values(p_request,auth.uid(),payload,sid,p_material,p_method,p_account,p_reference,p_due,res);
 return res;
end$$;
create function public.dtf_material_reserve_issue(p_request uuid,p_material text,p_machine uuid,p_quantity numeric,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r nexus_materials_private.reserve; old nexus_materials_private.reserve_issues;v numeric; note text:=trim(coalesce(p_note,''));
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 perform public.dtf_require_shift();
 if p_request is null or p_quantity is null or p_quantity<=0 or p_quantity<>round(p_quantity,3) or length(note) not between 1 and 300 or nexus_materials_private.reserve_service(p_material) is null then raise exception 'تحقق من الكمية والسبب';end if;
 select * into r from nexus_materials_private.reserve where material=p_material for update;
 select * into old from nexus_materials_private.reserve_issues where request_id=p_request;
 if found then
 if (old.actor,old.material,old.machine_id,old.quantity,old.note) is distinct from (auth.uid(),p_material,p_machine,p_quantity,note) then raise exception 'رقم العملية مستخدم';end if;
 return to_jsonb(old);end if;
 if not exists(select 1 from public.dtf_machines where id=p_machine and active and service_id=nexus_materials_private.reserve_service(p_material)) then raise exception 'المادة غير متوافقة مع الآلة';end if;
 if p_quantity>r.quantity then raise exception 'المخزون غير كافٍ';end if;
 v:=case when p_quantity=r.quantity then r.value_dzd else round(r.value_dzd*p_quantity/r.quantity,2) end;
 update nexus_materials_private.reserve set quantity=quantity-p_quantity,value_dzd=value_dzd-v,updated_at=now() where material=p_material;
 insert into nexus_materials_private.reserve_issues(request_id,actor,material,machine_id,quantity,value_dzd,note) values(p_request,auth.uid(),p_material,p_machine,p_quantity,v,note) returning * into old;
 return to_jsonb(old);
end$$;
create function public.dtf_material_reserve_board() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 return jsonb_build_object(
 'items',(select jsonb_agg(to_jsonb(r) order by material) from nexus_materials_private.reserve r),
 'machines',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'service_id',service_id) order by name),'[]'::jsonb) from public.dtf_machines where active),
 'issues',(select coalesce(jsonb_agg(to_jsonb(i) order by created_at desc),'[]'::jsonb) from (select x.*,m.name machine_name from nexus_materials_private.reserve_issues x join public.dtf_machines m on m.id=x.machine_id order by x.created_at desc limit 100)i));
end$$;
revoke all on function nexus_materials_private.reserve_service(text) from public,anon,authenticated;
revoke all on function public.dtf_material_reserve_purchase(uuid,uuid,text,integer,numeric,numeric,text,numeric,text,text,date,text),public.dtf_material_reserve_issue(uuid,text,uuid,numeric,text),public.dtf_material_reserve_board() from public,anon,authenticated;
grant execute on function public.dtf_material_reserve_purchase(uuid,uuid,text,integer,numeric,numeric,text,numeric,text,text,date,text),public.dtf_material_reserve_issue(uuid,text,uuid,numeric,text),public.dtf_material_reserve_board() to authenticated;
notify pgrst,'reload schema';

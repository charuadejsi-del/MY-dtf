-- Track cheque outcomes separately from initial purchase amounts.
create table nexus_materials_private.cheque_outcomes(
 purchase_id bigint primary key references public.dtf_supplier_purchases(id),request_id uuid unique not null,actor uuid not null,
 state text not null check(state in ('cleared','bounced','cancelled')),account text,note text not null,created_at timestamptz not null default now(),result jsonb
);
alter table nexus_materials_private.cheque_outcomes enable row level security;
revoke all on nexus_materials_private.cheque_outcomes from public,anon,authenticated;
create view nexus_materials_private.cheques as
select i.purchase_id,i.supplier_id,i.payment_ref reference,i.due,i.invoice_date,p.total-p.paid_now amount
from nexus_materials_private.invoices i join public.dtf_supplier_purchases p on p.id=i.purchase_id where i.method='cheque'
union all
select i.purchase_id,p.supplier_id,i.reference,i.due,(i.created_at at time zone 'Africa/Algiers')::date,p.total-p.paid_now
from nexus_materials_private.roll_purchases i join public.dtf_supplier_purchases p on p.id=i.purchase_id where i.method='cheque';
revoke all on nexus_materials_private.cheques from public,anon,authenticated;
-- Ordinary payments cannot pay money already committed to a pending cheque.
create or replace function public.dtf_supplier_pay(p_supplier uuid,p_amount numeric,p_note text default null) returns jsonb
language plpgsql security definer set search_path='public' as $$
declare d numeric;reserved numeric;
begin
 if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر';end if;
 perform dtf_require_shift();
 perform nexus_treasury_private.lock_ledger();
 d:=dtf_supplier_debt(p_supplier);
 select coalesce(sum(c.amount),0) into reserved from nexus_materials_private.cheques c where c.supplier_id=p_supplier and not exists(select 1 from nexus_materials_private.cheque_outcomes o where o.purchase_id=c.purchase_id);
 if p_amount is null or round(p_amount,2)<=0 then raise exception 'المبلغ غير صحيح';end if;
 if round(p_amount,2)>greatest(d-reserved,0) then raise exception 'المبلغ يتجاوز الدين الحر؛ راجع الشيكات المعلقة';end if;
 insert into dtf_supplier_payments(supplier_id,amount,note,created_by) values(p_supplier,round(p_amount,2),nullif(trim(coalesce(p_note,'')),''),auth.uid());
 return jsonb_build_object('debt',dtf_supplier_debt(p_supplier));
end$$;
create function public.dtf_material_cheques() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.due nulls last,x.purchase_id desc) from
 (select c.*,s.name supplier_name,coalesce(o.state,'pending') state,o.created_at resolved_at,o.account,o.note
 from nexus_materials_private.cheques c join public.dtf_suppliers s on s.id=c.supplier_id left join nexus_materials_private.cheque_outcomes o on o.purchase_id=c.purchase_id
 order by (o.purchase_id is null) desc,c.due nulls last,c.purchase_id desc limit 300)x),'[]'::jsonb);
end$$;
create function public.dtf_material_cheque_resolve(p_purchase bigint,p_request uuid,p_state text,p_account text,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c nexus_materials_private.cheques;old nexus_materials_private.cheque_outcomes;res jsonb;vnote text:=trim(coalesce(p_note,''));
begin
 if auth.uid() is null or public.dtf_my_role() is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_purchase is null or p_request is null or p_state is null or p_state not in ('cleared','bounced','cancelled') or length(vnote) not between 1 and 300 or (p_state<>'cleared' and p_account is not null) then raise exception 'تحقق من بيانات التسوية';end if;
 perform nexus_treasury_private.lock_ledger();
 select * into old from nexus_materials_private.cheque_outcomes where purchase_id=p_purchase;
 if found then if (old.request_id,old.actor,old.state,old.account,old.note) is distinct from (p_request,auth.uid(),p_state,p_account,vnote) then raise exception 'تمت التسوية مسبقاً';end if;return old.result;end if;
 perform public.dtf_require_shift();
 select * into c from nexus_materials_private.cheques where purchase_id=p_purchase;
 if not found or c.amount<=0 then raise exception 'شيك غير موجود';end if;
 insert into nexus_materials_private.cheque_outcomes(purchase_id,request_id,actor,state,account,note) values(p_purchase,p_request,auth.uid(),p_state,p_account,vnote);
 if p_state='cleared' then
  res:=public.dtf_treasury_source_pay('supplier',c.supplier_id,c.amount,'شيك #'||c.purchase_id||' · '||coalesce(c.reference,'')||' · '||vnote,case when p_account is null then 'transfer' else 'cash' end,p_account,p_request);
 else res:=jsonb_build_object('debt',public.dtf_supplier_debt(c.supplier_id));end if;
 res:=res||jsonb_build_object('state',p_state,'purchase_id',p_purchase,'amount',c.amount);
 update nexus_materials_private.cheque_outcomes set result=res where purchase_id=p_purchase;
 return res;
end$$;
revoke all on function public.dtf_material_cheques(),public.dtf_material_cheque_resolve(bigint,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.dtf_material_cheques(),public.dtf_material_cheque_resolve(bigint,uuid,text,text,text) to authenticated;
notify pgrst,'reload schema';

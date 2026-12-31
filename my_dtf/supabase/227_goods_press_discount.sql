-- 227 : de l'imprimeur au pressage en un seul geste, articles modifiables avant l'impression, remise au comptoir.
alter table public.dtf_orders add column if not exists counter_discount numeric not null default 0 check (counter_discount >= 0);
comment on column public.dtf_orders.counter_discount is 'Remise accordée au comptoir, déjà déduite de print_amount.';

do $$
declare s text; r record;
begin
 for r in select * from (values
  -- Prix verrouillé : seules les fonctions ci-dessous peuvent le changer (réglage local à la transaction).
  ('public.dtf_manual_order_guard()','if old.price_locked then new.print_amount','if old.price_locked and not coalesce(current_setting(''dtf.price_ok'',true)=''yes'',false) then new.print_amount'),
  ('public.dtf_on_order_change()',E'''الأمتار الحقيقية: '' || new.billed_meters || '' م — السعر: '' || new.print_amount || '' دج''',E'coalesce(nullif(current_setting(''dtf.price_note'',true),''''),''الأمتار الحقيقية: '' || new.billed_meters || '' م — السعر: '' || new.print_amount || '' دج'')'),
  ('public.dtf_counter_card_base_046(uuid)','''paid'', coalesce(o.amount_paid,0),','''paid'', coalesce(o.amount_paid,0), ''discount'', o.counter_discount,'),
  ('public.dtf_work_orders_confirmation()','''claimed_at'', x.claimed_at)','''claimed_at'', x.claimed_at, ''press_qty_total'', x.press_qty_total, ''goods'', case when x.order_type=''products'' then coalesce((select jsonb_agg(jsonb_build_object(''id'',i.id,''name'',i.product_name,''variant'',i.variant_name,''quantity'',i.quantity,''press'',i.press_required) order by i.id) from dtf_order_items i where i.order_id=x.id),''[]''::jsonb) end)'),
  -- « انتهت الطباعة » confirmé par l'opérateur : la commande d'articles part directement au pressage.
  ('public.dtf_finish_printing(uuid)','  -- The existing explicit operator confirmation means all physical files are finished.',E'  update dtf_orders set press_released_at=now(),status=case when press_qty_total=0 then ''ready_pickup''::dtf_order_status else status end\n    where id=p_order and order_type=''products'' and status=''printed'' and press_released_at is null;\n  if found then insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) select id,auth.uid(),''printed'',status,case when press_qty_total>0 then ''انتهت الطباعة، أُرسلت إلى الضغط'' else ''انتهت طباعة كل الملفات'' end from dtf_orders where id=p_order; end if;\n  -- The existing explicit operator confirmation means all physical files are finished.')
 ) v(fn,a,b) loop
  select pg_get_functiondef(r.fn::regprocedure) into s;
  if position(r.b in s)=0 then
   if position(r.a in s)=0 then raise exception '%: ancre introuvable',r.fn; end if;
   execute replace(s,r.a,r.b);
  end if;
 end loop;
end $$;

-- Articles d'une commande du comptoir : quantité, prix d'impression et de pressage à la pièce, avant l'impression seulement.
create or replace function public.dtf_order_items_set(p_order uuid,p_items jsonb,p_apply boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.dtf_orders;i public.dtf_order_items;x jsonb;seen uuid[]:='{}';k uuid;n int;ip numeric;pp numeric;d int;fee numeric;t0 numeric;t1 numeric;why text;chg text[]:='{}';line text;
begin
 if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_apply then perform public.dtf_require_shift();end if;
 select * into o from public.dtf_orders where id=p_order for update;
 if o.id is null or o.order_type<>'products' then raise exception 'الطلبية غير متاحة';end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'حدد السلع';end if;
 why:=case when o.status::text not in ('new','in_design','ready_to_print') or o.print_started_at is not null or exists(select 1 from public.dtf_print_runs r where r.order_id=o.id) then 'بدأت الطباعة، لا يمكن تغيير السلع'
  when o.reward_gross_amount is not null then 'على هذه الطلبية تخفيض مكافأة'
  when exists(select 1 from public.dtf_invoice_orders z join public.dtf_invoices v on v.id=z.invoice_id where z.order_id=o.id and v.status='locked') then 'الطلبية في فاتورة مقفلة' end;
 if p_apply and why is not null then raise exception '%',why;end if;
 fee:=case when o.opt_cut then coalesce(o.opt_cut_fee,0) else 0 end;
 select coalesce(sum(quantity*(article_price+print_price+press_price)),0) into t0 from public.dtf_order_items where order_id=o.id;
 t1:=t0;
 if p_apply then perform 1 from public.dtf_product_variants where id in (select variant_id from public.dtf_order_items where order_id=o.id) order by id for update;end if;
 for x in select value from jsonb_array_elements(p_items) loop
  k:=(x->>'id')::uuid;n:=(x->>'quantity')::int;ip:=(x->>'print_price')::numeric;pp:=(x->>'press_price')::numeric;
  select * into i from public.dtf_order_items where id=k and order_id=o.id;
  if i.id is null or k=any(seen) then raise exception 'تغيرت السلع، حدّث الطلبية';end if;seen:=array_append(seen,k);
  if n is null or n not between 1 and 100000 then raise exception 'العدد غير صحيح';end if;
  if ip is null or pp is null or ip<0 or pp<0 or ip>10000000 or pp>10000000 or ip<>round(ip,2) or pp<>round(pp,2) then raise exception 'السعر غير صحيح';end if;
  if not i.press_required and pp<>0 then raise exception 'هذه السلعة بدون ضغط';end if;
  if i.customer_returned>0 then raise exception 'أُرجعت سلع للزبون، لا يمكن التغيير';end if;
  t1:=t1-i.quantity*(i.article_price+i.print_price+i.press_price)+n*(i.article_price+ip+pp);
  if (n,ip,pp) is not distinct from (i.quantity,i.print_price,i.press_price) then continue;end if;
  line:=i.product_name||': '||concat_ws('، ',case when n<>i.quantity then 'العدد '||i.quantity||' → '||n end,case when ip<>i.print_price then 'الطباعة '||trim_scale(i.print_price)||' → '||trim_scale(ip)||' دج' end,case when pp<>i.press_price then 'الضغط '||trim_scale(i.press_price)||' → '||trim_scale(pp)||' دج' end);
  chg:=array_append(chg,line);
  if p_apply then
   d:=n-i.quantity;
   if i.origin='workshop' and d<>0 then
    update public.dtf_product_variants set stock=stock-d where id=i.variant_id and stock>=d;
    if not found then raise exception 'المخزون غير كافٍ: %',i.product_name;end if;
    insert into public.dtf_stock_moves(variant_id,order_item_id,kind,qty,unit_cost,actor_id) values(i.variant_id,i.id,case when d>0 then 'sale' else 'return' end,-d,i.purchase_price,auth.uid());
   end if;
   update public.dtf_order_items set quantity=n,print_price=ip,press_price=pp,customer_received=case when origin='customer' then n else 0 end where id=i.id;
  end if;
 end loop;
 if why is null and t1+fee+coalesce(o.delivery_fee,0)<coalesce(o.amount_paid,0) then why:='المجموع الجديد أقل من المدفوع ('||trim_scale(o.amount_paid)||' دج)';end if;
 if p_apply then
  if why is not null then raise exception '%',why;end if;
  if cardinality(chg)=0 then raise exception 'لا يوجد تغيير';end if;
  perform set_config('dtf.price_ok','yes',true);
  perform set_config('dtf.price_note','السعر الجديد: '||trim_scale(t1+fee)||' دج',true);
  update public.dtf_orders set print_amount=case when t1<>t0 then t1 else print_amount end,
   press_qty_total=(select coalesce(sum(quantity),0) from public.dtf_order_items where order_id=o.id and press_required) where id=o.id;
  perform set_config('dtf.price_ok','no',true);perform set_config('dtf.price_note','',true);
  if t1<>t0 and (select print_amount from public.dtf_orders where id=o.id) is distinct from t1+fee then raise exception 'لم يتغير السعر، أعد المحاولة';end if;
  insert into public.dtf_order_events(order_id,actor_id,from_status,to_status,note) values(o.id,auth.uid(),o.status,o.status,left('تعديل السلع: '||array_to_string(chg,'؛ ')||case when t1<>t0 then '. المجموع '||trim_scale(o.print_amount)||' → '||trim_scale(t1+fee)||' دج' else '' end,900));
 end if;
 return jsonb_build_object('old_amount',o.print_amount,'amount',case when t1<>t0 then t1+fee else o.print_amount end,'why',why,'changed',cardinality(chg),'applied',p_apply);
end $$;

-- Remise au comptoir : une ligne par commande, tout ou rien, une seule fois par numéro d'opération.
create or replace function public.dtf_counter_discount(p_lines jsonb,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old nexus_treasury_private.requests;pay jsonb;x jsonb;o public.dtf_orders;c numeric;rem numeric;fee numeric;res jsonb:='[]'::jsonb;ids uuid[]:='{}';
begin
 perform nexus_access_private.require_for(auth.uid(),'counter_payment');
 if auth.uid() is null or not coalesce(public.dtf_is_counter(),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 perform public.dtf_require_shift();
 if p_request is null or p_lines is null or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 200 then raise exception 'عملية غير صالحة';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text,730071));
 pay:=jsonb_build_object('kind','discount','lines',p_lines);
 select * into old from nexus_treasury_private.requests where id=p_request;
 if found then if old.actor<>auth.uid() or old.payload<>pay then raise exception 'رقم العملية مستخدم';end if;return old.result;end if;
 perform 1 from public.dtf_orders where id in (select (l->>'id')::uuid from jsonb_array_elements(p_lines) l) order by id for update;
 for x in select value from jsonb_array_elements(p_lines) loop
  select * into o from public.dtf_orders where id=(x->>'id')::uuid;c:=(x->>'amount')::numeric;
  if o.id is null or o.id=any(ids) or o.delivery_mode<>'pickup' or o.status::text not in ('ready_pickup','delivered') then raise exception 'الطلبية ليست جاهزة للدفع في الكونتوار';end if;ids:=array_append(ids,o.id);
  rem:=coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0)-coalesce(o.amount_paid,0);
  if (x->>'rest')::numeric is distinct from rem then raise exception 'تغيّر المبلغ، حدّث وأعد المحاولة';end if;
  if c is null or c<=0 or c<>round(c,2) or c>=rem or c>coalesce(o.print_amount,0) then raise exception 'التخفيض غير صحيح';end if;
  if o.reward_gross_amount is not null or exists(select 1 from nexus_rewards_private.group_redemptions g join nexus_group_private.members m on m.group_id=g.group_id where m.order_id=o.id and g.status in ('reserved','allocated','used')) then raise exception 'على MD% تخفيض مكافأة، لا يمكن جمع تخفيضين',o.code;end if;
  if exists(select 1 from public.dtf_invoice_orders z join public.dtf_invoices v on v.id=z.invoice_id where z.order_id=o.id and v.status='locked') then raise exception 'MD% في فاتورة مقفلة',o.code;end if;
  fee:=case when o.opt_cut then coalesce(o.opt_cut_fee,0) else 0 end;
  perform set_config('dtf.price_ok','yes',true);
  perform set_config('dtf.price_note','تخفيض '||trim_scale(c)||' دج. السعر: '||trim_scale(o.print_amount-c)||' دج',true);
  update public.dtf_orders set print_amount=o.print_amount-c-fee,counter_discount=counter_discount+c,price_locked=true where id=o.id;
  perform set_config('dtf.price_ok','no',true);perform set_config('dtf.price_note','',true);
  if (select print_amount from public.dtf_orders where id=o.id) is distinct from o.print_amount-c then raise exception 'تعذّر تخفيض MD%',o.code;end if;
  insert into public.dtf_order_events(order_id,actor_id,from_status,to_status,note) values(o.id,auth.uid(),o.status,o.status,'تخفيض في الكونتوار: '||trim_scale(c)||' دج، من '||trim_scale(o.print_amount)||' إلى '||trim_scale(o.print_amount-c)||' دج');
  res:=res||jsonb_build_array(public.dtf_counter_card(o.id));
 end loop;
 insert into nexus_treasury_private.requests(id,actor,payload,result) values(p_request,auth.uid(),pay,res);
 return res;
end $$;
revoke all on function public.dtf_order_items_set(uuid,jsonb,boolean),public.dtf_counter_discount(jsonb,uuid) from public,anon;
grant execute on function public.dtf_order_items_set(uuid,jsonb,boolean),public.dtf_counter_discount(jsonb,uuid) to authenticated;

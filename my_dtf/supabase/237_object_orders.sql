-- Commandes « impression sur objet » (tasse, polo, boîte…) venues du studio 3D.
-- La demande attend l'accord de l'atelier. À la confirmation seulement, une vraie commande produits est créée :
-- fichier prêt → impression, sinon → designer. Les commandes DTF habituelles ne changent pas.
create table if not exists public.dtf_object_requests(
 id uuid primary key,
 client_id uuid not null references public.dtf_profiles(id),
 code bigint not null unique,
 state text not null default 'waiting' check(state in('waiting','confirmed','rejected')),
 product text not null check(product ~ '^[a-z]{2,20}$'),
 product_name text not null check(length(product_name) between 1 and 80),
 color_name text not null default '' check(length(color_name)<=40),
 color text not null default '#FFFFFF' check(color ~ '^#[0-9A-Fa-f]{6}$'),
 service_id text not null references public.dtf_services(id),
 quantity integer not null check(quantity between 1 and 100000),
 sizes jsonb not null default '[]',
 places jsonb not null default '[]',
 mockups jsonb not null default '[]',
 files jsonb not null default '[]',
 checks jsonb not null default '[]',
 ready boolean not null default false,
 supply text not null default 'workshop' check(supply in('workshop','customer')),
 goods_here boolean not null default false,
 delivery_mode public.dtf_delivery_mode not null default 'pickup',
 ship_name text, ship_phone text, ship_wilaya text, ship_commune text, ship_address text,
 note text not null default '' check(length(note)<=2000),
 payload jsonb not null,
 order_id uuid unique references public.dtf_orders(id) on delete set null,
 reject_reason text,
 decided_by uuid, decided_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists dtf_object_requests_client on public.dtf_object_requests(client_id,created_at desc);
create index if not exists dtf_object_requests_waiting on public.dtf_object_requests(created_at) where state='waiting';
alter table public.dtf_object_requests enable row level security;
revoke all on public.dtf_object_requests from anon,authenticated;
grant select on public.dtf_object_requests to authenticated;
drop policy if exists dtf_object_requests_read on public.dtf_object_requests;
create policy dtf_object_requests_read on public.dtf_object_requests for select to authenticated
 using ((select public.dtf_my_role()) is not null and (client_id=(select auth.uid()) or (select public.dtf_is_staff_admin())));

drop trigger if exists dtf_object_section_insert on public.dtf_object_requests;
create trigger dtf_object_section_insert after insert on public.dtf_object_requests referencing new table as new_rows for each statement execute function nexus_section_private.emit('confirmations');
drop trigger if exists dtf_object_section_update on public.dtf_object_requests;
create trigger dtf_object_section_update after update on public.dtf_object_requests referencing new table as new_rows for each statement execute function nexus_section_private.emit('confirmations');

-- Le client envoie sa demande. Le serveur revérifie tout et décide lui-même si le fichier est prêt.
create or replace function public.dtf_object_request(p_id uuid,p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid:=auth.uid(); old public.dtf_object_requests; r public.dtf_object_requests; x jsonb; pre text; pth text; sz bigint;
 fs jsonb:='[]'; mk jsonb:='[]'; ck jsonb:='[]'; pl jsonb:='[]'; ss jsonb:='[]'; n integer; tot integer:=0; w numeric; h numeric; dpi numeric; ok boolean:=true; svc text; md public.dtf_delivery_mode; side text; one text;
begin
 if u is null or public.dtf_my_role()::text is distinct from 'client' then raise exception 'خاص بالزبائن' using errcode='42501';end if;
 if p_id is null or jsonb_typeof(p) is distinct from 'object' or length(p::text)>60000 then raise exception 'بيانات الطلب غير صحيحة';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text||':objects',0));
 select * into old from public.dtf_object_requests where id=p_id;
 if found then
  if old.client_id<>u or old.payload<>p then raise exception 'رقم الطلب مستخدم';end if;
  return jsonb_build_object('id',old.id,'code',old.code,'state',old.state);
 end if;
 if (select count(*) from public.dtf_object_requests where client_id=u and state='waiting')>=20 then raise exception 'لديك طلبيات كثيرة تنتظر التأكيد. انتظر رد الورشة';end if;
 if coalesce(p->>'product','') !~ '^[a-z]{2,20}$' or length(trim(coalesce(p->>'product_name',''))) not between 1 and 80 then raise exception 'المنتج غير صحيح';end if;
 if coalesce(p->>'color','') !~ '^#[0-9A-Fa-f]{6}$' or length(coalesce(p->>'color_name',''))>40 then raise exception 'اللون غير صحيح';end if;
 if coalesce(p->>'supply','') not in('workshop','customer') then raise exception 'حدد من يوفّر المنتج';end if;
 if length(coalesce(p->>'note',''))>2000 then raise exception 'الملاحظة طويلة جداً';end if;
 svc:=case when p->>'product' in('mug','bottle','box','book','stick') then 'uvdtf' when p->>'product'='jersey' then 'sublimation8ib' else 'dtf' end;
 if not exists(select 1 from public.dtf_services where id=svc and active) then select id into svc from public.dtf_services where active order by (id='dtf') desc,sort limit 1;end if;
 if svc is null then raise exception 'هذه الخدمة غير متوفرة حالياً';end if;
 -- tailles et quantités
 if jsonb_typeof(p->'sizes') is distinct from 'array' or jsonb_array_length(p->'sizes') not between 1 and 20 then raise exception 'حدد الكمية';end if;
 for x in select value from jsonb_array_elements(p->'sizes') loop
  if length(coalesce(x->>'size','')) >30 or coalesce(x->>'qty','') !~ '^[0-9]{1,6}$' then raise exception 'الكمية غير صحيحة';end if;
  n:=(x->>'qty')::integer; if n<1 or n>100000 then raise exception 'الكمية غير صحيحة';end if;
  tot:=tot+n; ss:=ss||jsonb_build_array(jsonb_build_object('size',trim(coalesce(x->>'size','')),'qty',n));
 end loop;
 if tot>100000 then raise exception 'الكمية غير صحيحة';end if;
 -- emplacements
 if jsonb_typeof(p->'places') is distinct from 'array' or jsonb_array_length(p->'places')>40 then raise exception 'أماكن الطباعة غير صحيحة';end if;
 for x in select value from jsonb_array_elements(p->'places') loop
  if length(coalesce(x->>'name','')) not between 1 and 60 or coalesce(x->>'w','') !~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' then raise exception 'أماكن الطباعة غير صحيحة';end if;
  pl:=pl||jsonb_build_array(jsonb_build_object('name',x->>'name','w',(x->>'w')::numeric));
 end loop;
 pre:=u::text||'/objects/'||p_id::text||'/';
 -- photos du produit décoré
 if jsonb_typeof(p->'mockups') is distinct from 'array' or jsonb_array_length(p->'mockups') not between 1 and 4 then raise exception 'صورة المنتج ناقصة';end if;
 for one in select value from jsonb_array_elements_text(p->'mockups') loop
  if one is null or not pg_catalog.starts_with(one,pre) or substr(one,length(pre)+1) !~ '^[0-9a-z-]{1,40}\.(jpg|png|webp)$' or not exists(select 1 from storage.objects s where s.bucket_id='dtf-images' and s.name=one) then raise exception 'صورة المنتج لم تصل، أعد المحاولة';end if;
  mk:=mk||pg_catalog.to_jsonb(one);
 end loop;
 -- fichiers d'impression : dimensions, transparence, bords, résolution
 if jsonb_typeof(p->'files') is distinct from 'array' or jsonb_array_length(p->'files') not between 1 and 4 then raise exception 'ملف الطباعة ناقص';end if;
 for x in select value from jsonb_array_elements(p->'files') loop
  pth:=x->>'path';
  if pth is null or not pg_catalog.starts_with(pth,pre) or substr(pth,length(pre)+1) !~ '^[0-9a-z-]{1,40}\.png$' then raise exception 'ملف الطباعة غير صحيح';end if;
  select (s.metadata->>'size')::bigint into sz from storage.objects s where s.bucket_id='dtf-images' and s.name=pth;
  if not found or coalesce(sz,0)<1 then raise exception 'ملف الطباعة لم يصل، أعد المحاولة';end if;
  if coalesce(x->>'w','') !~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' or coalesce(x->>'h','') !~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' or coalesce(x->>'dpi','') !~ '^[0-9]{1,5}$' then raise exception 'مقاس ملف الطباعة غير صحيح';end if;
  w:=(x->>'w')::numeric;h:=(x->>'h')::numeric;dpi:=(x->>'dpi')::numeric;side:=case when x->>'side'='B' then 'الخلف' else 'الأمام' end;
  if w<=0 or h<=0 then raise exception 'مقاس ملف الطباعة غير صحيح';end if;
  fs:=fs||jsonb_build_array(jsonb_build_object('path',pth,'name',left(coalesce(nullif(x->>'name',''),'design.png'),150),'size',sz,'side',side,'w',w,'h',h,'dpi',dpi));
  ck:=ck||jsonb_build_array(
   jsonb_build_object('ok',coalesce((x->>'alpha')::boolean,false),'t',case when coalesce((x->>'alpha')::boolean,false) then side||': الخلفية شفافة' else side||': الصورة لها خلفية تحتاج إلى قص' end),
   jsonb_build_object('ok',dpi>=200,'t',side||': الدقة '||dpi||' نقطة'||case when dpi>=200 then '' else '، ضعيفة على هذا المقاس' end),
   jsonb_build_object('ok',coalesce((x->>'clean')::boolean,false),'t',side||case when coalesce((x->>'clean')::boolean,false) then ': الحواف نظيفة' else ': حواف شبه شفافة تحتاج إلى تنظيف' end),
   jsonb_build_object('ok',coalesce((x->>'fit')::boolean,false) and least(w,h)<=57,'t',side||': '||trim_scale(w)||' × '||trim_scale(h)||' سم'||case when coalesce((x->>'fit')::boolean,false) and least(w,h)<=57 then '، داخل منطقة الطباعة' else '، خارج منطقة الطباعة' end));
 end loop;
 select bool_and((c->>'ok')::boolean) into ok from jsonb_array_elements(ck) c;
 md:=(p->>'delivery_mode')::public.dtf_delivery_mode;
 if md is null then raise exception 'حدد طريقة الاستلام';end if;
 if length(trim(coalesce(p->>'ship_name',''))) not between 2 and 120 or length(regexp_replace(coalesce(p->>'ship_phone',''),'[^0-9]','','g')) not between 9 and 15 then raise exception 'الاسم أو رقم الهاتف ناقص';end if;
 if md<>'pickup' and (length(coalesce(p->>'ship_wilaya','')) not between 1 and 80 or length(coalesce(p->>'ship_commune','')) not between 1 and 120) then raise exception 'حدد الولاية والبلدية';end if;
 if length(coalesce(p->>'ship_address',''))>400 then raise exception 'العنوان طويل جداً';end if;
 insert into public.dtf_object_requests(id,client_id,code,product,product_name,color_name,color,service_id,quantity,sizes,places,mockups,files,checks,ready,supply,delivery_mode,ship_name,ship_phone,ship_wilaya,ship_commune,ship_address,note,payload)
 values(p_id,u,nextval('public.dtf_orders_code_seq'),p->>'product',trim(p->>'product_name'),coalesce(p->>'color_name',''),upper(p->>'color'),svc,tot,ss,pl,mk,fs,ck,coalesce(ok,false),p->>'supply',md,trim(p->>'ship_name'),trim(p->>'ship_phone'),
  case when md<>'pickup' then p->>'ship_wilaya' end,case when md<>'pickup' then p->>'ship_commune' end,case when md<>'pickup' then nullif(trim(coalesce(p->>'ship_address','')),'') end,trim(coalesce(p->>'note','')),p) returning * into r;
 insert into public.dtf_notifications(user_id,order_id,title,body) select id,null,'طلبية منتج جديدة MD'||r.code,r.product_name||' × '||r.quantity||'، تنتظر تأكيدك' from public.dtf_profiles where active and role::text in('admin','manager');
 return jsonb_build_object('id',r.id,'code',r.code,'state',r.state);
end$$;

-- Tableau de l'atelier : demandes en attente et commandes d'objets encore ouvertes.
create or replace function public.dtf_object_board() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare yal boolean;
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in('admin','manager'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 select default_carrier='yalidine' into yal from dtf_ship_config where id=1;
 return coalesce((select jsonb_agg((to_jsonb(q)-'payload'-'decided_by')||jsonb_build_object('client_name',c.full_name,'client_code',c.client_code,'client_phone',coalesce(nullif(q.ship_phone,''),c.phone),
  'status',o.status,'amount',o.print_amount,'fee',o.delivery_fee,'paid',o.amount_paid,'press_done',o.press_qty_done,'press_total',o.press_qty_total,'promised_at',o.promised_at,'return_reason',o.return_reason,'moved_at',coalesce(o.updated_at,q.created_at),
  'designer',(select full_name from dtf_profiles where id=o.designer_id),
  'fee_hint',case when q.delivery_mode='pickup' or coalesce(yal,false) then 0 else coalesce((select case when q.delivery_mode='stopdesk' then coalesce(m.desk,s.desk) else coalesce(m.home,s.home) end from dtf_ship_rates s left join dtf_ship_communes m on m.wilaya_code=s.wilaya_code and lower(m.name)=lower(trim(coalesce(q.ship_commune,''))) where s.wilaya_code=dtf_wilaya_code(q.ship_wilaya) limit 1),0) end)
  order by q.created_at) from dtf_object_requests q join dtf_profiles c on c.id=q.client_id left join dtf_orders o on o.id=q.order_id
  where q.state='waiting' or (q.state='confirmed' and o.status::text not in('delivered','cancelled','rejected'))),'[]'::jsonb);
end$$;

-- Confirmation : prix, accord du client et provenance du produit obligatoires. Une seule transaction, une seule fois.
create or replace function public.dtf_object_confirm(p_id uuid,p_price numeric,p_delivery numeric,p_supply text,p_lines jsonb,p_promised timestamptz,p_agreed boolean) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare q dtf_object_requests; c dtf_profiles; o dtf_orders; v dtf_product_variants; pr dtf_products; x jsonb; s jsonb; n integer; total integer:=0; art numeric; itemid uuid; prev integer; des uuid; wc integer; est numeric; amount numeric; seen jsonb:='[]';
begin
 perform nexus_access_private.require_for(auth.uid(),'confirm_order');
 if not coalesce(dtf_my_role()::text in('admin','manager'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 perform dtf_require_shift();
 select * into q from dtf_object_requests where id=p_id for update;
 if q.id is null then raise exception 'الطلبية غير موجودة';end if;
 if q.state<>'waiting' then raise exception 'تمت معالجة هذه الطلبية';end if;
 if p_agreed is distinct from true then raise exception 'أكّد موافقة الزبون على السعر والتصميم أولاً';end if;
 if p_price is null or not(p_price>0 and p_price<=10000000) or p_price<>round(p_price,2) then raise exception 'اكتب سعر القطعة';end if;
 if p_delivery is null or not(p_delivery>=0 and p_delivery<=1000000) or p_delivery<>round(p_delivery,2) then raise exception 'سعر التوصيل غير صحيح';end if;
 if q.delivery_mode='pickup' and p_delivery<>0 then raise exception 'هذه طلبية استلام من الورشة، بلا توصيل';end if;
 if p_promised is null or p_promised<=now() then raise exception 'حدد موعد التسليم';end if;
 if coalesce(p_supply,'') not in('workshop','customer') then raise exception 'حدد من يوفّر المنتج';end if;
 select * into c from dtf_profiles where id=q.client_id and role='client' and active;
 if c.id is null then raise exception 'حساب الزبون غير مفعّل';end if;
 if not exists(select 1 from dtf_machines m where m.active and dtf_machine_supports(m.id,q.service_id)) then raise exception 'لا توجد آلة مفعّلة لهذه الخدمة';end if;
 if not q.ready then
  select id into des from dtf_profiles where active and role='designer' order by id limit 1;
  if des is null then raise exception 'الملف يحتاج تصميماً ولا يوجد مصمم مفعّل';end if;
 end if;
 if p_supply='workshop' then
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) is distinct from jsonb_array_length(q.sizes) then raise exception 'اختر المنتج من المخزون لكل مقاس';end if;
  perform 1 from dtf_product_variants where id in(select nullif(j->>'variant_id','')::uuid from jsonb_array_elements(p_lines) j) order by id for update;
 end if;
 if q.delivery_mode<>'pickup' then
  wc:=dtf_wilaya_code(q.ship_wilaya);
  select case when q.delivery_mode='stopdesk' then coalesce(m.desk,r.desk) else coalesce(m.home,r.home) end into est from dtf_ship_rates r left join dtf_ship_communes m on m.wilaya_code=r.wilaya_code and lower(m.name)=lower(trim(coalesce(q.ship_commune,''))) where r.wilaya_code=wc limit 1;
 end if;
 amount:=p_price*q.quantity;
 insert into dtf_orders(id,code,client_id,status,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,delivery_fee,ship_name,ship_phone,ship_wilaya,ship_commune,ship_address,ship_wilaya_code,ship_fee,client_note,order_kind,service_id,designer_id,pickup_code,order_source,order_type,promised_at,deposit,needs_design,press_qty_total,price_locked,created_by,request_id,amount_paid)
 overriding system value
 values(q.id,q.code,q.client_id,case when q.ready then 'ready_to_print'::dtf_order_status else 'in_design'::dtf_order_status end,0,0,0,amount,q.delivery_mode,p_delivery,q.ship_name,q.ship_phone,q.ship_wilaya,q.ship_commune,q.ship_address,wc,coalesce(nullif(p_delivery,0),nullif(est,0)),
  nullif(concat_ws(' · ',q.product_name||' '||q.color_name,(select string_agg((z->>'name')||' '||(z->>'w')||' سم','، ') from jsonb_array_elements(q.places) z),nullif(q.note,'')),''),
  case when q.ready then 'ready' else 'design' end,q.service_id,des,dtf_new_pickup_code(),'counter','products',p_promised,0,not q.ready,q.quantity,true,auth.uid(),q.id,0) returning * into o;
 update dtf_orders set confirmed_by=auth.uid(),confirmed_at=now(),confirm_note='وافق الزبون على السعر والتصميم' where id=o.id;
 for s,n in select value,ordinality::integer-1 from jsonb_array_elements(q.sizes) with ordinality loop
  total:=(s->>'qty')::integer; v:=null; pr:=null; art:=0;
  if p_supply='workshop' then
   select * into v from dtf_product_variants where id=nullif(p_lines->n->>'variant_id','')::uuid and active;
   select * into pr from dtf_products where id=v.product_id and active;
   if pr.id is null then raise exception 'اختر المنتج من المخزون%',case when s->>'size'<>'' then ' للمقاس '||(s->>'size') else '' end;end if;
   art:=least(coalesce(v.sale_price,0),p_price);
  end if;
  insert into dtf_order_items(order_id,variant_id,product_name,variant_name,origin,quantity,article_price,print_price,press_price,purchase_price,customer_received,press_required)
  values(o.id,v.id,coalesce(pr.name,q.product_name),case when v.id is null then coalesce(nullif(concat_ws(' · ',nullif(s->>'size',''),nullif(q.color_name,'')),''),'قياس واحد') else concat_ws(' · ',v.label,nullif(v.color,'')) end,p_supply,total,art,p_price-art,0,case when v.id is null then 0 else v.purchase_price end,case when p_supply='customer' then total else 0 end,true) returning id into itemid;
  if v.id is not null then
   update dtf_product_variants set stock=stock-total where id=v.id and stock>=total returning stock into prev;
   if not found then raise exception 'المخزون غير كافٍ: % %',pr.name,concat_ws(' ',v.label,v.color);end if;
   insert into dtf_stock_moves(variant_id,order_item_id,kind,qty,unit_cost,actor_id) values(v.id,itemid,'sale',-total,v.purchase_price,auth.uid());
   if prev<=v.low_stock and prev+total>v.low_stock then insert into dtf_notifications(user_id,order_id,title,body) select id,o.id,'المخزون منخفض',pr.name||' · '||v.label||' : '||prev from dtf_profiles where active and role::text in('admin','manager');end if;
  end if;
 end loop;
 for x in select value from jsonb_array_elements(q.files) loop
  insert into dtf_order_images(order_id,storage_path,width_cm,height_cm,quantity,storage,file_name,file_size)
  values(o.id,x->>'path',(x->>'w')::numeric,(x->>'h')::numeric,q.quantity,'supabase',x->>'name',(x->>'size')::bigint);
 end loop;
 update dtf_object_requests set state='confirmed',order_id=o.id,supply=p_supply,decided_by=auth.uid(),decided_at=now(),updated_at=now() where id=q.id;
 insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) values(o.id,auth.uid(),o.status,o.status,'تأكيد طلبية منتج، '||case when q.ready then 'الملف جاهز: إلى الطباعة' else 'الملف يحتاج تصميماً: إلى المصمم' end);
 insert into dtf_notifications(user_id,order_id,title,body) values(q.client_id,o.id,'تم تأكيد طلبيتك MD'||q.code,q.product_name||' × '||q.quantity||'، المجموع '||trim_scale(amount+p_delivery)||' دج');
 if des is not null then insert into dtf_notifications(user_id,order_id,title,body) values(des,o.id,'طلبية منتج تحتاج تصميماً MD'||q.code,q.product_name||' × '||q.quantity);end if;
 return jsonb_build_object('order_id',o.id,'code',q.code,'status',o.status,'total',amount+p_delivery);
end$$;

create or replace function public.dtf_object_reject(p_id uuid,p_reason text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare q dtf_object_requests;
begin
 perform nexus_access_private.require_for(auth.uid(),'reject_order');
 if not coalesce(dtf_my_role()::text in('admin','manager'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 if length(trim(coalesce(p_reason,''))) not between 1 and 1000 then raise exception 'اكتب سبب الرفض';end if;
 perform dtf_require_shift();
 select * into q from dtf_object_requests where id=p_id for update;
 if q.id is null or q.state<>'waiting' then raise exception 'تمت معالجة هذه الطلبية';end if;
 update dtf_object_requests set state='rejected',reject_reason=trim(p_reason),decided_by=auth.uid(),decided_at=now(),updated_at=now() where id=q.id;
 insert into dtf_notifications(user_id,order_id,title,body) values(q.client_id,null,'رُفضت طلبيتك MD'||q.code,trim(p_reason));
end$$;

-- Produits apportés par le client : l'atelier note leur arrivée, avant ou après la confirmation.
create or replace function public.dtf_object_here(p_id uuid,p_here boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
 if not coalesce(dtf_my_role()::text in('admin','manager'),false) or p_here is null then raise exception 'غير مسموح' using errcode='42501';end if;
 update dtf_object_requests set goods_here=p_here,updated_at=now() where id=p_id and state<>'rejected';
 if not found then raise exception 'الطلبية غير موجودة';end if;
end$$;

revoke all on function public.dtf_object_here(uuid,boolean) from public,anon;
grant execute on function public.dtf_object_here(uuid,boolean) to authenticated;
revoke all on function public.dtf_object_request(uuid,jsonb),public.dtf_object_board(),public.dtf_object_confirm(uuid,numeric,numeric,text,jsonb,timestamptz,boolean),public.dtf_object_reject(uuid,text) from public,anon;
grant execute on function public.dtf_object_request(uuid,jsonb),public.dtf_object_board(),public.dtf_object_confirm(uuid,numeric,numeric,text,jsonb,timestamptz,boolean),public.dtf_object_reject(uuid,text) to authenticated;

-- Les commandes produits livrées (mode ≠ retrait) n'existaient pas : elles passent de « expédiée » à « livrée ». Le retrait au comptoir garde ses règles.
create or replace function public.dtf_manual_order_guard() returns trigger language plpgsql set search_path to 'public' as $$
declare sent boolean:=old.delivery_mode<>'pickup' and old.status='shipped';
begin
 if old.order_source<>'counter' then return new; end if;
 if old.price_locked and not coalesce(current_setting('dtf.price_ok',true)='yes',false) then new.print_amount:=old.print_amount;new.price_per_meter:=old.price_per_meter;new.price_locked:=true; end if;
 if new.status='delivered' and old.status<>'delivered' and not sent then
   if old.status<>'ready_pickup' or new.amount_paid is distinct from old.amount_paid then raise exception 'استعمل تسليم الكونتوار بعد تسجيل الدفعات'; end if;
   if old.print_amount>old.amount_paid and not exists(select 1 from dtf_profiles where id=old.client_id and credit_allowed) then raise exception 'الزبون غير مسموح له بالدين'; end if;
 end if;
 if old.order_type='products' and new.status='ready_pickup' and (new.press_qty_done<new.press_qty_total or new.press_released_at is null) then
   if old.status='printing' then new.status:='printed'; else raise exception 'الضغط غير مكتمل'; end if;
 end if;
 if old.order_type='products' and new.status='delivered' and ((old.status<>'ready_pickup' and not sent) or new.press_qty_done<>new.press_qty_total) then raise exception 'الطلبية غير جاهزة'; end if;
 if new.status='cancelled' and old.status<>'cancelled' and not coalesce(current_setting('dtf.manual_cancel',true)='yes',false) then raise exception 'استعمل إلغاء الطلبية اليدوية'; end if;
 return new;
end$$;
create or replace function public.dtf_manual_return_guard() returns trigger language plpgsql set search_path to 'public' as $$
begin if old.order_type='products' and new.status='delivered' and old.status<>'delivered' and not(old.delivery_mode<>'pickup' and old.status='shipped') and exists(select 1 from dtf_order_items where order_id=old.id and customer_returned<customer_received) then raise exception 'أكد إرجاع سلع الزبون'; end if;return new;end$$;

-- La photo du produit décoré suit la commande : designer, imprimeur et pressage la voient dans la fiche.
create or replace function public.dtf_order_custom_designs(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare o public.dtf_orders;r text;q public.dtf_client_quotes;b public.dtf_object_requests;
begin
 select * into o from public.dtf_orders where id=p_order;
 r:=public.dtf_my_role()::text;
 if auth.uid() is null or o.id is null or r is null or not coalesce((
 r in ('admin','manager') or (r='client' and o.client_id=auth.uid()) or (r='designer' and o.designer_id=auth.uid())
 or (r='printer' and (o.printer_id=auth.uid() or exists(select 1 from public.dtf_machines m where m.id=o.machine_id and m.active and m.assigned_operator_id=auth.uid())))
 or (r='presser' and o.order_type='products' and o.press_qty_total>0 and o.status in ('printing','printed','ready_pickup'))
 ),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into b from public.dtf_object_requests where order_id=p_order;
 if found then return jsonb_build_array(jsonb_build_object('product_name',b.product_name,'variant_name',b.color_name,'quantity',b.quantity,
  'designs',(select jsonb_agg(jsonb_build_object('path',m.v,'zone',case when m.n=1 then 'front' else 'back' end,'name',case when m.n=1 then 'صورة المنتج' else 'الجهة الأخرى' end,'note','','width_cm',null,'height_cm',null) order by m.n) from jsonb_array_elements_text(b.mockups) with ordinality m(v,n))));end if;
 select * into q from public.dtf_client_quotes where order_id=p_order and state='converted';
 if not found then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(jsonb_build_object('product_name',x->>'product_name','variant_name',x->>'variant_name','quantity',x->'quantity','designs',x->'designs')) from jsonb_array_elements(q.items)x where jsonb_typeof(x->'designs')='array' and jsonb_array_length(x->'designs')>0),'[]'::jsonb);
end$$;

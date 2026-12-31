create trigger g1 before update on dtf_orders for each row execute function dtf_manual_order_guard(); create trigger g2 before update of status on dtf_orders for each row execute function dtf_manual_return_guard();
do $$
declare cl uuid:=gen_random_uuid(); ad uuid:=gen_random_uuid(); de uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); pr uuid; v uuid; j jsonb; p jsonb; r jsonb; o dtf_orders; msg text;
begin
 insert into dtf_profiles(id,role,full_name,phone,active) values(cl,'client','Client','0550000000',true),(ad,'admin','Admin','1',true),(de,'designer','Des','2',true);
 insert into dtf_products(name,service_id) values('MUG','uvdtf') returning id into pr; insert into dtf_product_variants(product_id,label,color,stock,purchase_price,sale_price,low_stock) values(pr,'250 ml','أبيض',50,120,300,5) returning id into v;
 insert into storage.objects select 'dtf-images',cl||'/objects/'||i||'/'||f,'{"size":1234}' from unnest(array[a,b,c]) i, unnest(array['m1.jpg','p1.png']) f;
 perform set_config('t.uid',cl::text,true);
 p:=jsonb_build_object('product','mug','product_name','كوب','color','#FFFFFF','color_name','أبيض','supply','workshop','note','','sizes','[{"size":"","qty":30}]'::jsonb,'places','[{"name":"الواجهة","w":8}]'::jsonb,'mockups',jsonb_build_array(cl||'/objects/'||a||'/m1.jpg'),'files',jsonb_build_array(jsonb_build_object('path',cl||'/objects/'||a||'/p1.png','name','x.png','w',8,'h',6,'dpi',300,'alpha',true,'clean',true,'fit',true,'side','A')),'delivery_mode','pickup','ship_name','Client','ship_phone','0550000000');
 r:=dtf_object_request(a,p); assert (r->>'state')='waiting'; assert (dtf_object_request(a,p)->>'code')=(r->>'code'),'idempotent';
 assert not exists(select 1 from dtf_orders),'rien avant confirmation'; assert (select ready from dtf_object_requests where id=a);
 begin perform dtf_object_board(); assert false; exception when insufficient_privilege then null; end;
 begin perform dtf_object_confirm(a,100,0,'customer',null,now()+interval '1 day',true); assert false; exception when insufficient_privilege then null; end;
 -- fichier faible → designer, livraison, produit du client
 p:=jsonb_set(jsonb_set(jsonb_set(replace(p::text,a::text,b::text)::jsonb,'{files,0,dpi}','61'),'{supply}','"customer"'),'{delivery_mode}','"home"')||'{"ship_wilaya":"Alger","ship_commune":"Draria"}'; perform dtf_object_request(b,p); assert not (select ready from dtf_object_requests where id=b);
 begin perform dtf_object_request(c,p); assert false; exception when raise_exception then null; end; -- fichiers d'une autre demande
 p:=replace(p::text,b::text,c::text)::jsonb; perform dtf_object_request(c,p);
 perform set_config('t.uid',ad::text,true); assert jsonb_array_length(dtf_object_board())=3; 
 begin perform dtf_object_confirm(a,500,0,'workshop',jsonb_build_array(jsonb_build_object('variant_id',v)),now()+interval '1 day',false); assert false; exception when raise_exception then null; end;
 begin perform dtf_object_confirm(a,null,0,'workshop',jsonb_build_array(jsonb_build_object('variant_id',v)),now()+interval '1 day',true); assert false; exception when raise_exception then null; end;
 begin perform dtf_object_confirm(a,500,0,'workshop','[{}]',now()+interval '1 day',true); assert false; exception when raise_exception then null; end;
 r:=dtf_object_confirm(a,500,0,'workshop',jsonb_build_array(jsonb_build_object('variant_id',v)),now()+interval '1 day',true);
 select * into o from dtf_orders where id=a; assert o.status='ready_to_print' and o.print_amount=15000 and o.code=(r->>'code')::bigint and o.press_qty_total=30; assert (select stock from dtf_product_variants where id=v)=20;
 assert (select article_price+print_price from dtf_order_items where order_id=a)=500; assert (select count(*) from dtf_order_images where order_id=a)=1; assert jsonb_array_length(dtf_order_custom_designs(a))=1;
 begin perform dtf_object_confirm(a,500,0,'workshop','[]',now()+interval '1 day',true); assert false; exception when raise_exception then null; end;
 r:=dtf_object_confirm(b,1800.5,600,'customer',null,now()+interval '1 day',true); select * into o from dtf_orders where id=b; assert o.status='in_design' and o.designer_id=de and o.needs_design and o.delivery_fee=600 and o.ship_fee=600 and (r->>'total')::numeric=1800.5*30+600; 
 -- livraison : expédiée → livrée ; retrait : comptoir seulement
 update dtf_orders set status='printed',press_released_at=now() where id=b; update dtf_orders set press_qty_done=30,status='ready_pickup' where id=b; update dtf_orders set status='shipped' where id=b; update dtf_orders set status='delivered',amount_paid=100 where id=b; assert (select status from dtf_orders where id=b)='delivered';
 begin update dtf_orders set status='delivered' where id=a; assert false; exception when raise_exception then null; end;
 perform dtf_object_reject(c,'لا يرد'); assert (select state from dtf_object_requests where id=c)='rejected'; assert jsonb_array_length(dtf_object_board())=1;
 raise notice 'OBJECT ORDERS: PASSED';
end$$;

begin;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$ declare p uuid; r uuid:=gen_random_uuid(); cl uuid; dr uuid; c jsonb; rows jsonb:=jsonb_build_array(jsonb_build_object('label','20 × 30','color','أسود','stock',10,'purchase_price',300,'sale_price',400,'low_stock',2),jsonb_build_object('label','30 × 40','color','أبيض','stock',5,'purchase_price',300,'sale_price',400,'low_stock',2));
begin
 p:=dtf_product_batch_create(r,null,'dtf','Test batch',rows);
 perform dtf_product_batch_create(r,null,'dtf','Test batch',rows);
 if (select sum(stock) from dtf_product_variants where product_id=p)<>15 then raise exception 'batch duplicated';end if;
 cl:=(dtf_counter_create_client('Test customer','0550000001')->>'id')::uuid;
 dr:=dtf_manual_begin(cl);
 perform dtf_manual_register_file(auth.uid(),dr,auth.uid()::text||'/'||dr::text||'/test.pdf','test.pdf',100);
 c:=dtf_counter_create_product_order(dr,'dtf',100,jsonb_build_array(jsonb_build_object('origin','customer','product_name','Custom shirt','variant_name','XL / blue','quantity',3,'print_price',100,'press_price',0,'press_required',false)),now()+interval '2 days',false,0);
 if (c->>'total')::numeric<>300 or (select sum(stock) from dtf_product_variants where product_id=p)<>15 or (select press_qty_total from dtf_orders where id=dr)<>0 then raise exception 'custom customer item failed';end if;
 update dtf_orders set status='printing' where id=dr;
 update dtf_orders set status='ready_pickup' where id=dr;
 if (select status from dtf_orders where id=dr)<>'printed' then raise exception 'print confirmation bypass';end if;
 perform dtf_manual_confirm_print(dr);
 if (select status from dtf_orders where id=dr)<>'ready_pickup' then raise exception 'optional press failed';end if;
end $$;
rollback;
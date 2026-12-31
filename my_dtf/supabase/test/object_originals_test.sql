do $$
declare cl uuid:=gen_random_uuid(); cl2 uuid:=gen_random_uuid(); ad uuid:=gen_random_uuid(); de uuid; d uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); m uuid:=gen_random_uuid(); k1 text; k2 text; k3 text; p jsonb; r jsonb;
begin
 delete from dtf_profiles where role='designer'; insert into dtf_profiles(id,role,full_name,phone) values(cl,'client','C','0550000001'),(cl2,'client','D','0550000002'),(ad,'admin','A','1'); insert into dtf_profiles(role,full_name,phone) values('designer','X','3') returning id into de;
 insert into storage.objects select 'dtf-images',cl||'/objects/'||d||'/'||f,'{"size":9}' from unnest(array['m1.jpg','p1.png']) f;
 k1:=cl||'/'||d||'/1_a.pdf';k2:=cl||'/'||d||'/2_b.psd';k3:=cl||'/'||d||'/3_c.ai';
 perform set_config('t.uid',cl::text,true); assert not dtf_manual_can_upload(d); assert dtf_object_begin(d)='[]'; assert dtf_manual_can_upload(d);
 perform dtf_manual_register_file(cl,d,k1,'a.pdf',100); perform dtf_manual_register_file(cl,d,k1,'a.pdf',100); perform dtf_manual_register_file(cl,d,k2,'b.psd',200); perform dtf_manual_register_file(cl,d,k3,'c.ai',300);
 assert jsonb_array_length(dtf_object_begin(d))=3; perform dtf_object_file_drop(k3); assert jsonb_array_length(dtf_object_begin(d))=2;
 begin perform dtf_manual_register_file(cl,d,cl2||'/'||d||'/x','x',1); assert false; exception when raise_exception then null; end;
 perform set_config('t.uid',cl2::text,true); assert not dtf_manual_can_upload(d); begin perform dtf_object_begin(d); assert false; exception when raise_exception then null; end; begin perform dtf_manual_register_file(cl2,d,cl2||'/'||d||'/x','x',1); assert false; exception when raise_exception then null; end; perform dtf_object_file_drop(k1); assert not dtf_preview_allowed(k1);
 perform set_config('t.uid',cl::text,true);
 p:=jsonb_build_object('product','polo','product_name','بولو','color','#14284F','color_name','كحلي','supply','customer','note','','sizes','[{"size":"M","qty":2}]'::jsonb,'places','[]'::jsonb,'mockups',jsonb_build_array(cl||'/objects/'||d||'/m1.jpg'),'files',jsonb_build_array(jsonb_build_object('path',cl||'/objects/'||d||'/p1.png','name','x.png','w',8,'h',6,'dpi',90,'alpha',true,'clean',true,'fit',true,'side','A')),'delivery_mode','pickup','ship_name','Client','ship_phone','0550000000','need_file',true,'originals','[]'::jsonb);
 begin perform dtf_object_request_v2(d,p); assert false; exception when raise_exception then null; end;
 begin perform dtf_object_request_v2(d,jsonb_set(p,'{originals}',jsonb_build_array(jsonb_build_object('key',k3)))); assert false; exception when raise_exception then null; end;
 p:=jsonb_set(p,'{originals}',jsonb_build_array(jsonb_build_object('key',k1,'studio',true),jsonb_build_object('key',k2,'studio',false))); r:=dtf_object_request_v2(d,p); assert (dtf_object_request_v2(d,p)->>'code')=(r->>'code'); assert not dtf_manual_can_upload(d);
 perform dtf_object_file_drop(k1); assert jsonb_array_length(dtf_object_originals(d))=2,'après envoi, plus de retrait';
 perform set_config('t.uid',de::text,true); assert not dtf_preview_allowed(k1),'designer : pas avant la confirmation';
 perform set_config('t.uid',ad::text,true); assert dtf_preview_allowed(k1); assert not dtf_preview_allowed(k3); assert (select jsonb_array_length(x->'originals') from jsonb_array_elements(dtf_object_board()) x where x->>'id'=d::text)=2;
 assert (select array_agg(z) from dtf_r2_cancelled_keys() z)=array[k3]; assert dtf_r2_can_delete(k3) and not dtf_r2_can_delete(k1); perform dtf_r2_mark_deleted(k3); assert not exists(select 1 from dtf_r2_cancelled_keys());
 perform dtf_object_confirm(d,500,0,'customer',null,now()+interval '1 day',true); assert (select count(*) from dtf_order_images where order_id=d)=1,'les originaux ne partent jamais seuls à l''impression';
 perform set_config('t.uid',de::text,true); assert dtf_preview_allowed(k1); assert jsonb_array_length(dtf_object_order_files(d)->'originals')=2;
 -- dossier du poste : déclaré avec la taille exacte, puis effaçable par celui qui l'a enregistré et par l'administration
 assert dtf_object_order_files(d)->>'client_name'='C' and dtf_object_order_files(d)->>'client_phone' is not null and not dtf_object_order_files(d) ? 'payload' and dtf_object_order_files(d)->>'promised_at' is not null;
 assert not dtf_r2_can_delete(k1);
 begin perform dtf_object_files_saved(d,'PC-1',jsonb_build_array(jsonb_build_object('key',k1,'path','D:/x.pdf','size',99))); assert false,'taille fausse'; exception when raise_exception then null; end; assert not dtf_r2_can_delete(k1);
 begin perform dtf_object_files_saved(d,'PC-1',jsonb_build_array(jsonb_build_object('key',k1,'path','D:/x.pdf','size',100),jsonb_build_object('key','autre','path','D:/y','size',1))); assert false,'clé étrangère'; exception when raise_exception then null; end; assert not dtf_r2_can_delete(k1),'tout ou rien';
 perform set_config('t.uid',cl::text,true); begin perform dtf_object_files_saved(d,'PC-1',jsonb_build_array(jsonb_build_object('key',k1,'path','D:/x.pdf','size',100))); assert false,'client'; exception when insufficient_privilege then null; end;
 perform set_config('t.uid',de::text,true); assert dtf_object_files_saved(d,'PC-1',jsonb_build_array(jsonb_build_object('key',k1,'path','D:/x.pdf','size',100)))=1; assert dtf_r2_can_delete(k1) and not dtf_r2_can_delete(k2);
 perform set_config('t.uid',ad::text,true); assert (select array_agg(z) from dtf_r2_cancelled_keys() z)=array[k1]; perform set_config('t.uid',de::text,true);
 perform dtf_r2_mark_deleted(k1); assert not dtf_preview_allowed(k1) and dtf_preview_allowed(k2); assert (select x->>'host' from jsonb_array_elements(dtf_object_order_files(d)->'originals') x where (x->>'gone')::boolean)='PC-1';
 begin perform dtf_object_files_saved(d,'PC-2',jsonb_build_array(jsonb_build_object('key',k1,'path','D:/x.pdf','size',100))); assert false,'déjà effacé'; exception when raise_exception then null; end;
 -- brouillon de comptoir inchangé
 insert into dtf_manual_drafts values(m,ad,cl); perform set_config('t.uid',ad::text,true); assert dtf_manual_can_upload(m); perform dtf_manual_register_file(ad,m,ad||'/'||m||'/z.pdf','z.pdf',5); assert (select count(*) from dtf_manual_files)=1; assert dtf_r2_can_accept(1000) and not dtf_r2_can_accept(9::bigint*1024*1024*1024);
 raise notice 'OBJECT ORIGINALS: PASSED';
end$$;

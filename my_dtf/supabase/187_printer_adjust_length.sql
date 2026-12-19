-- Le poste d'impression corrige le métrage après vérification dans PrintExp, avant le début de l'impression.
-- Le prix du mètre déjà accordé à la commande est conservé ; le client est notifié.
create or replace function public.dtf_printer_set_length(p_order uuid, p_length_cm numeric) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare o dtf_orders; old_m numeric; new_m numeric; amt numeric; mn numeric;
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in ('admin','manager','printer'),false) then raise exception 'غير مسموح'; end if;
 if p_length_cm is null or p_length_cm<=0 or p_length_cm>10000000 or p_length_cm<>round(p_length_cm,1) then raise exception 'أدخل المتراج الصحيح'; end if;
 perform dtf_require_shift();
 select * into o from dtf_orders where id=p_order for update;
 if o.id is null or not dtf_can_see_order(o.id) then raise exception 'الطلبية غير متاحة'; end if;
 if o.status<>'ready_to_print' then raise exception 'يمكن تعديل المتراج قبل بدء الطباعة فقط'; end if;
 if o.order_type<>'print' then raise exception 'طلبيات السلع تُحسب بالحبة'; end if;
 if o.needs_confirmation then raise exception 'أكّد الطلبية مع الزبون أولاً'; end if;
 if exists(select 1 from nexus_quality_private.recovery_jobs where order_id=o.id) or exists(select 1 from dtf_print_runs r where r.order_id=o.id and r.outcome='completed' and coalesce(r.reported_m,0)>0) then raise exception 'بدأت طباعة هذه الطلبية؛ لا يمكن تعديل المتراج هنا'; end if;
 if coalesce(o.price_per_meter,0)<=0 then raise exception 'سعر المتر غير محدد لهذه الطلبية'; end if;
 old_m:=coalesce(o.billed_meters,round(coalesce(o.final_length_cm,o.estimated_length_cm,0)/100,3));
 new_m:=round(p_length_cm/100,3);
 select case when coalesce(o.service_id,'dtf')='dtf' then (select min_order_amount from dtf_settings where id=1) else (select min_order_amount from dtf_services where id=o.service_id) end into mn;
 amt:=round(greatest(new_m*o.price_per_meter,coalesce(mn,0)));
 update dtf_orders set final_length_cm=p_length_cm,billed_meters=new_m,print_amount=amt where id=o.id;
 insert into dtf_order_events(order_id,actor_id,from_status,to_status,note)
  values(o.id,auth.uid(),o.status,o.status,'تعديل المتراج بعد فحص PrintExp: '||old_m||' → '||new_m||' م');
 if new_m<>old_m then
  insert into dtf_notifications(user_id,order_id,title,body)
   values(o.client_id,o.id,'تحديث متراج الطلبية MD'||o.code,'المتراج الحقيقي '||new_m||' م · المبلغ '||(select print_amount from dtf_orders where id=o.id)||' دج');
 end if;
 return jsonb_build_object('billed_meters',new_m,'print_amount',(select print_amount from dtf_orders where id=o.id));
end $$;
revoke all on function public.dtf_printer_set_length(uuid,numeric) from public,anon;
grant execute on function public.dtf_printer_set_length(uuid,numeric) to authenticated;
notify pgrst,'reload schema';

begin;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$
declare w uuid:='00000000-0000-0000-0000-000000000002';a jsonb;
begin
 assert (public.dtf_staff_action_permissions(w)->'confirm_order'->>'allowed')::boolean;
 perform public.dtf_set_staff_action_permissions(w,'{"confirm_order":false,"reject_order":false,"shipment_create":false}'::jsonb);
 assert not (public.dtf_staff_action_permissions(w)->'confirm_order'->>'allowed')::boolean;
 perform set_config('request.jwt.claim.sub',w::text,true);
 assert not (public.dtf_my_action_permissions()->>'confirm_order')::boolean;
 begin perform public.dtf_confirm_order(gen_random_uuid(),null);raise exception 'test failed';exception when others then if sqlerrm<>'الصلاحية غير متاحة لهذا الحساب' then raise;end if;end;
 begin perform public.dtf_reject_unconfirmed(gen_random_uuid(),'test');raise exception 'test failed';exception when others then if sqlerrm<>'الصلاحية غير متاحة لهذا الحساب' then raise;end if;end;
 begin perform public.dtf_ship_create_claim(gen_random_uuid(),w,gen_random_uuid());raise exception 'test failed';exception when others then if sqlerrm<>'الصلاحية غير متاحة لهذا الحساب' then raise;end if;end;
 begin perform public.dtf_set_staff_action_permissions(w,'{"confirm_order":true}'::jsonb);raise exception 'test failed';exception when others then if sqlerrm='test failed' then raise;end if;end;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 perform public.dtf_set_staff_action_permissions(w,'{"confirm_order":true}'::jsonb);
 assert (public.dtf_staff_action_permissions(w)->'confirm_order'->>'allowed')::boolean;
 assert not has_function_privilege('anon','public.dtf_staff_action_permissions(uuid)','EXECUTE');
end$$;
rollback;

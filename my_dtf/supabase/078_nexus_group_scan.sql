-- 078: exact shared collection-code lookup. No single-order scan fallthrough.
create function public.dtf_group_by_code(p_code text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare gid uuid;owner_id uuid; c text:=upper(trim(coalesce(p_code,'')));
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role() in ('admin','manager','counter','client'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 if c !~ '^MG[0-9]{1,18}$' then raise exception 'رقم المجموعة غير صالح';end if;
 select g.id,g.client_id into gid,owner_id from nexus_group_private.groups g
 join nexus_group_private.members m on m.group_id=g.id and m.position=1
 join public.dtf_orders o on o.id=m.order_id where 'MG'||o.code::text=c;
 if gid is null or (owner_id<>auth.uid() and not coalesce(public.dtf_my_role() in ('admin','manager','counter'),false)) then raise exception 'المجموعة غير متاحة' using errcode='42501';end if;
 return nexus_group_private.snapshot(gid);
end$$;
revoke all on function public.dtf_group_by_code(text) from public,anon,authenticated;
grant execute on function public.dtf_group_by_code(text) to authenticated;
-- A ready group remains discoverable even when the workshop has a large archive.
create or replace function public.dtf_group_list() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role() in ('admin','manager','counter','client'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 return coalesce((select jsonb_agg(nexus_group_private.snapshot(g.id) order by case when g.state='submitted' then 0 when g.state='draft' then 1 else 2 end,g.created_at desc) from
 (select id,created_at,state from nexus_group_private.groups where (client_id=auth.uid() or (public.dtf_my_role() in ('admin','manager','counter') and state in ('submitted','delivered'))) and state<>'cancelled'
 order by case when state='submitted' then 0 when state='draft' then 1 else 2 end,created_at desc limit 100)g),'[]'::jsonb);
end$$;
notify pgrst,'reload schema';

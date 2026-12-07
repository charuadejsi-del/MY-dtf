-- Promotion automatique : commandes réellement livrées, décision manuelle prioritaire.
alter table public.dtf_profiles add column if not exists trust_mode text not null default 'auto' check(trust_mode in ('auto','manual_on','manual_off'));
-- Preserve all decisions made by the previous RPC, even explicit refusal.
update public.dtf_profiles set trust_mode=case when trusted then 'manual_on' else 'manual_off' end
 where role='client' and trust_mode='auto' and trusted_by is not null;
create index if not exists dtf_orders_delivered_client_idx on public.dtf_orders(client_id) where status='delivered';
create or replace function public.dtf_trusted_profile_guard() returns trigger language plpgsql set search_path=public as $$
begin
 if tg_op='INSERT' then
  new.trusted:=false;new.trusted_by:=null;new.trusted_at:=null;new.trust_mode:='auto';
 elsif (new.trusted,new.trusted_by,new.trusted_at,new.trust_mode) is distinct from (old.trusted,old.trusted_by,old.trusted_at,old.trust_mode) then
  if current_user in ('anon','authenticated') then raise exception 'خاص بالمدير والمسيّر';end if;
  if new.trust_mode='auto' and new.trusted_by is null and new.trusted and old.trust_mode='auto' then
   -- Automatic promotion only through the internal definer helper; no client write policy permits it.
   null;
  elsif auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'خاص بالمدير والمسيّر';
  end if;
 end if;
 return new;
end $$;
create table if not exists public.dtf_trust_settings(id integer primary key check(id=1),threshold integer not null check(threshold between 1 and 1000));
insert into public.dtf_trust_settings(id,threshold) values(1,10) on conflict(id) do nothing;
alter table public.dtf_trust_settings enable row level security;
revoke all on public.dtf_trust_settings from public,anon,authenticated;
-- Serialize promotion and manual decisions on the same profile row.
create or replace function public.dtf_auto_promote_client(p_client uuid) returns boolean language plpgsql security definer set search_path=public as $$
declare p dtf_profiles;n bigint;lim integer;
begin
 select * into p from dtf_profiles where id=p_client and role='client' and active for update;
 if not found or p.trusted or p.trust_mode<>'auto' then return false;end if;
 select threshold into lim from dtf_trust_settings where id=1;
 select count(*) into n from dtf_orders where client_id=p_client and status='delivered';
 if n<lim then return false;end if;
 update dtf_profiles set trusted=true,trusted_by=null,trusted_at=now() where id=p_client;
 insert into dtf_notifications(user_id,order_id,title,body) values(p_client,null,'تهانينا! أصبحت الآن زبوناً مميّزاً ⭐','طلبياتك القادمة لا تحتاج إلى تأكيد الورشة.');
 return true;
end $$;
create or replace function public.dtf_auto_trust_on_delivery() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.status='delivered' and (tg_op='INSERT' or old.status is distinct from new.status) then
  perform dtf_auto_promote_client(new.client_id);
 end if;
 return null;
-- Never block a physical delivery because the optional reward failed. Next delivery or manual reset retries.
exception when others then raise warning 'Automatic trust promotion failed: %',sqlerrm;return null;
end $$;
create or replace trigger dtf_auto_trust_on_delivery after insert or update of status on public.dtf_orders for each row execute function public.dtf_auto_trust_on_delivery();
create or replace function public.dtf_set_client_trusted(p_client uuid,p_trusted boolean) returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) or p_trusted is null then raise exception 'خاص بالمدير والمسيّر';end if;
 update dtf_profiles set trusted=p_trusted,trust_mode=case when p_trusted then 'manual_on' else 'manual_off' end,trusted_by=auth.uid(),trusted_at=now() where id=p_client and role='client';
 if not found then raise exception 'زبون غير موجود';end if;
end $$;
create or replace function public.dtf_reset_client_trust_auto(p_client uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'خاص بالمدير والمسيّر';end if;
 update dtf_profiles set trust_mode='auto',trusted=false,trusted_by=null,trusted_at=null where id=p_client and role='client';
 if not found then raise exception 'زبون غير موجود';end if;
 perform dtf_auto_promote_client(p_client);
end $$;
create or replace function public.dtf_client_trust_info(p_client uuid default null) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid:=coalesce(p_client,auth.uid());
begin
 if auth.uid() is null or not (uid=auth.uid() or coalesce(dtf_my_role() in ('admin','manager'),false)) then raise exception 'غير مسموح';end if;
 return (select jsonb_build_object('trusted',p.trusted,'mode',p.trust_mode,'delivered',(select count(*) from dtf_orders where client_id=p.id and status='delivered'),'threshold',(select threshold from dtf_trust_settings where id=1)) from dtf_profiles p where id=uid and role='client');
end $$;
create or replace function public.dtf_trust_threshold() returns integer language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_my_role() in ('admin','manager'),false) then raise exception 'غير مسموح';end if;
 return (select threshold from dtf_trust_settings where id=1);
end $$;
create or replace function public.dtf_set_trust_threshold(p_threshold integer) returns void language plpgsql security definer set search_path=public as $$
declare c uuid;
begin
 if auth.uid() is null or dtf_my_role() is distinct from 'admin' or p_threshold is null or p_threshold not between 1 and 1000 then raise exception 'خاص بالمدير — عدد غير صالح';end if;
 update dtf_trust_settings set threshold=p_threshold where id=1;
 -- Raising the threshold never revokes earned privileges. Lowering it evaluates eligible auto clients.
 for c in select p.id from dtf_profiles p where role='client' and active and not trusted and trust_mode='auto' and (select count(*) from dtf_orders o where o.client_id=p.id and o.status='delivered')>=p_threshold order by p.id loop
  perform dtf_auto_promote_client(c);
 end loop;
end $$;
revoke all on function public.dtf_auto_promote_client(uuid),public.dtf_auto_trust_on_delivery(),public.dtf_trusted_profile_guard(),public.dtf_set_client_trusted(uuid,boolean),public.dtf_reset_client_trust_auto(uuid),public.dtf_client_trust_info(uuid),public.dtf_trust_threshold(),public.dtf_set_trust_threshold(integer) from public,anon,authenticated;
grant execute on function public.dtf_set_client_trusted(uuid,boolean),public.dtf_reset_client_trust_auto(uuid),public.dtf_client_trust_info(uuid),public.dtf_trust_threshold(),public.dtf_set_trust_threshold(integer) to authenticated;
-- Existing eligible clients qualify too; previous manual decisions and old orders remain unchanged.
do $$ declare c uuid;begin
 for c in select p.id from dtf_profiles p where p.role='client' and p.active and not p.trusted and p.trust_mode='auto' and (select count(*) from dtf_orders o where o.client_id=p.id and o.status='delivered') >= (select threshold from dtf_trust_settings where id=1) order by p.id loop perform dtf_auto_promote_client(c);end loop;
end $$;
notify pgrst,'reload schema';

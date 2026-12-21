-- Protect sensitive profile fields from direct client writes.
-- Existing trusted server RPCs and service operations retain their behavior.
create function public.dtf_profile_sensitive_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user not in ('authenticated','anon') then return new; end if;
  if public.dtf_my_role()::text = 'admin' then return new; end if;
  if tg_op = 'INSERT' then
    if new.special_price is not null or new.credit_allowed is distinct from false
       or new.invoice_enabled is distinct from false or new.active is distinct from true
       or new.role::text is distinct from 'client' then
      raise exception 'حقول الحساب الحساسة خاصة بالإدارة' using errcode='42501';
    end if;
  elsif (new.special_price,new.credit_allowed,new.invoice_enabled,new.active,new.created_at)
      is distinct from (old.special_price,old.credit_allowed,old.invoice_enabled,old.active,old.created_at) then
    raise exception 'حقول الحساب الحساسة خاصة بالإدارة' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function public.dtf_profile_sensitive_guard() from public,anon,authenticated;
create trigger dtf_profile_sensitive_guard before insert or update on public.dtf_profiles
for each row execute function public.dtf_profile_sensitive_guard();

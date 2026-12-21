-- 039 : liaison automatique PrintExp → machine (voir migration appliquée dtf_039_printexp_autolink).
-- La première imprimante PrintExp qui envoie des relevés est liée à la seule machine DTF active
-- sans identifiant (vide ou « UNCONFIGURED »).
create or replace function public.dtf_live_autolink_trg()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare mid uuid; n int;
begin
  if new.machine_id is not null or upper(coalesce(new.printer_key, '')) like 'ECO-%' or new.printer_key = 'UNCONFIGURED' then return new; end if;
  if exists (select 1 from dtf_machines where printexp_id = new.printer_key) then return new; end if;
  select count(*), min(id::text)::uuid into n, mid from dtf_machines where active and (printexp_id is null or printexp_id = 'UNCONFIGURED');
  if n = 1 then
    update dtf_machines set printexp_id = new.printer_key where id = mid;
    insert into dtf_machine_events (machine_id, kind, from_status, to_status, actor_id, note)
    select mid, 'status', status, status, auth.uid(), 'رُبطت تلقائياً بـ PrintExp: ' || new.printer_key from dtf_machines where id = mid;
    new.machine_id := mid;
  end if;
  return new;
exception when others then raise warning 'PrintExp autolink failed: %', sqlerrm; return new;
end $$;
create trigger dtf_live_autolink before insert or update on public.dtf_machine_live
  for each row execute function public.dtf_live_autolink_trg();
revoke all on function public.dtf_live_autolink_trg() from public, anon, authenticated;

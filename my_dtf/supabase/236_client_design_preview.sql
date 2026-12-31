-- 236 : le client voit son vrai fichier (PDF, PNG, AI, TIF) dans ses commandes, même livrées ou annulées.
-- 1) Un aperçu fait par l'atelier est rangé dans le dossier du membre de l'équipe : le client n'avait pas le droit de le lire.
create index if not exists dtf_order_images_thumb_idx on public.dtf_order_images(thumb_path) where thumb_path is not null;
create or replace function public.dtf_my_preview(p_name text)
returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from public.dtf_order_images i join public.dtf_orders o on o.id = i.order_id
    where i.thumb_path = p_name and o.client_id = auth.uid() and public.dtf_my_role() is not null)
$$;
revoke all on function public.dtf_my_preview(text) from public, anon;
grant execute on function public.dtf_my_preview(text) to authenticated;
drop policy if exists "dtf-images aperçu de ma commande" on storage.objects;
create policy "dtf-images aperçu de ma commande" on storage.objects for select to authenticated
  using (bucket_id = 'dtf-images' and public.dtf_my_preview(name));

-- 2) Aperçus manquants que ce PC peut faire : fichiers déjà rangés sur lui, ou encore dans le nuage.
create or replace function public.dtf_preview_missing(p_host text)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if auth.uid() is null or not coalesce(dtf_my_role()::text in ('admin','manager','printer'), false) or length(coalesce(p_host, '')) = 0 then
    raise exception 'غير مسموح' using errcode = '42501'; end if;
  -- Jamais pendant une impression sur ce PC : la machine passe avant les aperçus.
  if exists (select 1 from dtf_machine_live l where l.collector = left(p_host, 80) and l.activity in ('printing','paused') and l.read_at > now() - interval '3 minutes') then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
    select i.id, i.file_name, i.file_size, i.width_cm, i.height_cm, i.created_at,
      case when i.pc_host = left(p_host, 80) and i.pc_path is not null and i.pc_deleted_at is null then i.pc_path end as pc_path,
      case when i.r2_deleted_at is null then i.storage_path end as key
    from dtf_order_images i
    where i.thumb_path is null and i.storage = 'r2' and coalesce(i.file_size, 0) > 0
      and coalesce(i.file_name, i.storage_path) ~* '\.(pdf|ai|tiff?|png|jpe?g|webp)$'
      and ((i.pc_host = left(p_host, 80) and i.pc_path is not null and i.pc_deleted_at is null)
        or (i.r2_deleted_at is null and dtf_can_see_order(i.order_id)))
    order by i.created_at desc limit 200) x), '[]'::jsonb);
end $$;
revoke all on function public.dtf_preview_missing(text) from public, anon;
grant execute on function public.dtf_preview_missing(text) to authenticated;

-- 3) Enregistrer l'aperçu d'un fichier rangé sur le PC de l'atelier, même si la commande était à un autre imprimeur.
do $$
declare d text; a text := 'and public.dtf_can_see_order(i.order_id)) then';
begin
  d := pg_get_functiondef('public.dtf_preview_save(uuid,text)'::regprocedure);
  if position('i.pc_path is not null' in d) = 0 then
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'ancre dtf_preview_save'; end if;
    execute replace(d, a, 'and (public.dtf_can_see_order(i.order_id) or (i.pc_path is not null and i.pc_deleted_at is null and public.dtf_my_role()::text=''printer''))) then');
  end if;
  d := pg_get_functiondef('public.dtf_preview_allowed(text)'::regprocedure); a := '\.(pdf|ai)$';
  if position(a in d) > 0 then execute replace(d, a, '\.(pdf|ai|tiff?|png|jpe?g|webp)$'); end if;
end $$;

-- Yalidine : distinguer "livré" (encaissé chez le client, pas encore versé par Yalidine)
-- de "payé" (Yalidine a effectivement versé l'argent), et créer automatiquement une
-- entrée de trésorerie (Caisse Réception) quand un colis passe à "payé".
-- Rien n'est supprimé ni modifié dans l'existant : ajout de colonne + nouvelles fonctions.

alter table public.dtf_orders add column if not exists ship_paid_at timestamptz;

-- Variante interne de nexus_treasury_private.post() pour les écritures créées par le
-- système (synchronisation automatique), où il n'y a pas d'auth.uid() (pas d'utilisateur
-- connecté). Même logique de validation et de verrouillage que post(), acteur explicite.
create or replace function nexus_treasury_private.post_system(
  p_id uuid, p_actor uuid, p_kind text, p_source text, p_destination text,
  p_amount bigint, p_reason text, p_category text default null, p_ref text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare j nexus_treasury_private.journal;
begin
  perform nexus_treasury_private.lock_ledger();
  if p_id is null or p_actor is null or p_amount is null or p_amount not between 1 and 100000000000000
  or length(trim(coalesce(p_reason,''))) not between 1 and 500 or (p_source is null and p_destination is null)
  or p_source is not distinct from p_destination then raise exception 'حركة مالية غير صالحة'; end if;
  select * into j from nexus_treasury_private.journal where id=p_id;
  if found then return to_jsonb(j); end if;
  if p_source is not null and nexus_treasury_private.balance(p_source)<p_amount then raise exception 'الرصيد غير كافٍ'; end if;
  insert into nexus_treasury_private.journal(id,actor,kind,source,destination,amount,reason,category,source_ref)
  values(p_id,p_actor,p_kind,p_source,p_destination,p_amount,trim(p_reason),p_category,p_ref) returning * into j;
  return to_jsonb(j);
end$$;
revoke all on function nexus_treasury_private.post_system(uuid,uuid,text,text,text,bigint,text,text,text) from public,anon,authenticated;

-- Appelée par la synchronisation (dtf-dhd/track) quand Yalidine marque un colis "payé".
-- Idempotente : un deuxième appel pour le même colis ne crée pas une deuxième écriture
-- (source_ref unique) et ne touche rien si déjà marqué payé.
create or replace function public.dtf_yalidine_mark_paid(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.dtf_orders; sysid uuid:='00000000-0000-0000-0000-00000000da7a'::uuid;
begin
  select * into o from public.dtf_orders where id=p_order_id for update;
  if not found or o.carrier<>'Yalidine' then raise exception 'طلب غير صالح'; end if;
  if o.ship_paid_at is not null then return jsonb_build_object('already',true); end if;
  update public.dtf_orders set ship_paid_at=clock_timestamp() where id=p_order_id;
  if coalesce(o.ship_cod,0)>0 and exists(select 1 from nexus_treasury_private.config) then
    begin
      perform nexus_treasury_private.post_system(gen_random_uuid(), sysid, 'courier', null, 'reception',
        round(o.ship_cod)::bigint, 'ياليدين — تحصيل طرد #'||o.code, null, 'yalidine-paid:'||o.id);
    exception when others then
      insert into public.dtf_notifications(user_id,order_id,title,body)
      select p.id, o.id, 'فشل ترحيل مبلغ ياليدين تلقائياً — طلبية #'||o.code, sqlerrm
      from public.dtf_profiles p where p.role in ('admin','manager') and p.active;
    end;
  end if;
  return jsonb_build_object('ok',true);
end$$;
revoke all on function public.dtf_yalidine_mark_paid(uuid) from public,anon,authenticated;
grant execute on function public.dtf_yalidine_mark_paid(uuid) to service_role;

-- Ajout additif : chaque fichier d'une commande manuelle peut être rattaché à son produit (dtf_order_items).
alter table public.dtf_order_images add column if not exists item_id uuid references public.dtf_order_items(id) on delete set null;
create index if not exists dtf_order_images_item_idx on public.dtf_order_images(item_id) where item_id is not null;
do $m$
declare f regprocedure:='public.dtf_manual_commit(uuid,text,numeric,numeric,numeric,text,jsonb,timestamptz,boolean,text)'::regprocedure; s text;
begin
 s:=pg_get_functiondef(f);
 if position('fmap' in s)>0 then return; end if;
 if position('prev integer;' in s)=0 or position('returning id into itemid;' in s)=0 or position('from dtf_manual_files where draft_id=d.id;' in s)=0 then raise exception 'dtf_manual_commit: points d''ancrage introuvables'; end if;
 s:=replace(s,'prev integer;','prev integer; fmap jsonb:=''[]''::jsonb;');
 s:=replace(s,'returning id into itemid;','returning id into itemid; fmap:=fmap||jsonb_build_array(jsonb_build_object(''item'',itemid,''files'',case when jsonb_typeof(i->''files'')=''array'' then i->''files'' else ''[]''::jsonb end));');
 s:=replace(s,'from dtf_manual_files where draft_id=d.id;','from dtf_manual_files where draft_id=d.id;
 update dtf_order_images im set item_id=(m.v->>''item'')::uuid from jsonb_array_elements(fmap) as m(v), jsonb_array_elements(m.v->''files'') as ff(x) where im.order_id=o.id and im.item_id is null and im.file_name=ff.x->>''name'' and im.file_size=(ff.x->>''size'')::bigint;');
 execute s;
end $m$;

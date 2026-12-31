-- 248 : à côté d'une phrase retenue, la version claire que Claude en a donnée, ou le vrai nom quand la dictée l'écrit autrement
-- (étiquette « name » : « اطلسبرينت » = Atlas Print). Mêmes droits que la table : comptes « مدير » seulement.
alter table public.dtf_assistant_learned add column if not exists phrase text
  constraint dtf_assistant_learned_phrase_check check (char_length(btrim(phrase)) between 2 and 300);

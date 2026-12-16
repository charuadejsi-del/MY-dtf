-- Avoid unnecessary row versions in the push scheduler; preserve all locks and notification decisions.
DO $patch$
DECLARE d text; old_text text := 'set scope_fingerprints=current_scopes,fingerprint=md5(current_scopes::text) where id;';
new_text text := 'set scope_fingerprints=current_scopes,fingerprint=md5(current_scopes::text) where id and (scope_fingerprints is distinct from current_scopes or fingerprint is distinct from md5(current_scopes::text));';
BEGIN
  SELECT pg_get_functiondef('nexus_push_private.dispatch(boolean)'::regprocedure) INTO d;
  IF strpos(d,new_text)>0 THEN RETURN; END IF;
  IF (length(d)-length(replace(d,old_text,'')))/length(old_text)<>1 THEN RAISE EXCEPTION 'Unexpected push dispatch definition'; END IF;
  EXECUTE replace(d,old_text,new_text);
END $patch$;
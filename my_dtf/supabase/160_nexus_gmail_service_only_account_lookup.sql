ALTER FUNCTION public.dtf_gmail_find_account(text) SECURITY DEFINER;
REVOKE ALL ON FUNCTION public.dtf_gmail_find_account(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_gmail_find_account(text) TO service_role;

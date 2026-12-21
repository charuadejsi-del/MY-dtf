-- Support read-only recovery/order lookups without altering the industrial reporter.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
CREATE INDEX IF NOT EXISTS dtf_print_runs_linked_order_idx ON public.dtf_print_runs(order_id) WHERE order_id IS NOT NULL;
ANALYZE public.dtf_print_runs;

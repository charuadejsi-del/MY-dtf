-- Explicit funding/receiving account for a supplier or courier settlement.
-- Request registry preserves the original result even when the response is lost.
create table nexus_treasury_private.requests(
 id uuid primary key,actor uuid not null,payload jsonb not null,result jsonb not null,at timestamptz not null default clock_timestamp()
);
alter table nexus_treasury_private.requests enable row level security;
revoke all on nexus_treasury_private.requests from public,anon,authenticated;
create function public.dtf_treasury_source_pay(p_kind text,p_target uuid,p_amount numeric,p_note text,p_method text,p_account text,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare payload jsonb;old nexus_treasury_private.requests;result jsonb;sid bigint;prior bigint;ready boolean;
begin
 perform nexus_treasury_private.role_check(true);perform nexus_treasury_private.lock_ledger();
 if p_kind is null or p_kind not in ('supplier','courier') or p_target is null or p_request is null or p_amount is null or round(p_amount,2)<=0 or p_amount>1000000000000
 or p_method is null or p_method not in ('cash','transfer','other') or (p_method='cash') is distinct from (p_account is not null) then raise exception 'عملية غير صالحة';end if;
 payload:=jsonb_build_object('kind',p_kind,'target',p_target,'amount',round(p_amount,2),'note',coalesce(p_note,''),'method',p_method,'account',p_account);
 select * into old from nexus_treasury_private.requests where id=p_request;
 if found then
 if old.actor<>auth.uid() or old.payload<>payload then raise exception 'رقم العملية مستخدم';end if;return old.result;
 end if;
 perform nexus_treasury_private.require_ready();
 if p_method='cash' and p_account='reception' then perform nexus_treasury_private.require_drawer();end if;
 select coalesce(max(source_id),0) into prior from nexus_treasury_private.pending where kind=p_kind;
 if p_kind='supplier' then result:=public.dtf_supplier_pay(p_target,round(p_amount,2),p_note);
 else result:=public.dtf_courier_settle(p_target,round(p_amount,2),p_note);end if;
 select source_id into strict sid from nexus_treasury_private.pending where kind=p_kind and source_id>prior and actor=auth.uid() and resolved_at is null;
 perform public.dtf_treasury_resolve(p_kind,sid,p_method,p_account,p_request);
 result:=result||jsonb_build_object('treasuryRequest',p_request,'sourceId',sid,'account',p_account,'method',p_method);
 insert into nexus_treasury_private.requests(id,actor,payload,result) values(p_request,auth.uid(),payload,result);
 return result;
end$$;
-- Deduplicate newly submitted customer payments; the original RPC continues to enforce shift and order permissions.
create function public.dtf_treasury_customer_pay(p_kind text,p_target uuid,p_amount numeric,p_method text,p_note text,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare payload jsonb;old nexus_treasury_private.requests;result jsonb;
begin
 perform nexus_treasury_private.role_check();
 if p_kind is null or p_kind not in ('counter','debt') or p_target is null or p_request is null or p_amount is null or round(p_amount,2)<=0 or p_amount>1000000000000 then raise exception 'عملية غير صالحة';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text,730071));
 payload:=jsonb_build_object('kind',p_kind,'target',p_target,'amount',round(p_amount,2),'method',p_method,'note',coalesce(p_note,''));
 select * into old from nexus_treasury_private.requests where id=p_request;
 if found then if old.actor<>auth.uid() or old.payload<>payload then raise exception 'رقم العملية مستخدم';end if;return old.result;end if;
 if p_kind='counter' then result:=public.dtf_counter_pay(p_target,round(p_amount,2),p_method,p_note);
 else result:=public.dtf_client_pay_debt(p_target,round(p_amount,2),p_method,p_note);end if;
 insert into nexus_treasury_private.requests(id,actor,payload,result) values(p_request,auth.uid(),payload,result);
 return result;
end$$;
revoke all on function public.dtf_treasury_source_pay(text,uuid,numeric,text,text,text,uuid),public.dtf_treasury_customer_pay(text,uuid,numeric,text,text,uuid) from public,anon,authenticated;
grant execute on function public.dtf_treasury_source_pay(text,uuid,numeric,text,text,text,uuid),public.dtf_treasury_customer_pay(text,uuid,numeric,text,text,uuid) to authenticated;
notify pgrst,'reload schema';

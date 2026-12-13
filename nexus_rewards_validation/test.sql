\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create table public.dtf_profiles(id uuid primary key,role text not null,active boolean not null);
create table public.dtf_orders(id uuid primary key,client_id uuid not null references public.dtf_profiles(id),status text not null,print_amount numeric,delivery_fee numeric,amount_paid numeric,service_id text,created_at timestamptz not null default now());
create schema nexus_group_private;
create table nexus_group_private.groups(id uuid primary key,client_id uuid not null,state text not null,created_at timestamptz not null default now());
create table nexus_group_private.members(group_id uuid references nexus_group_private.groups(id),order_id uuid unique references public.dtf_orders(id));
\ir engine.sql
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); o uuid; o2 uuid; g uuid; i int; r text;
begin
 insert into public.dtf_profiles values(a,'client',true),(b,'client',true);
 o:=gen_random_uuid(); insert into public.dtf_orders values(o,a,'delivered',100,10,110,'dtf',now());
 if nexus_rewards_private.reconcile(o)<>'disabled' then raise exception 'flag'; end if;
 update nexus_rewards_private.control set enabled=true,enabled_at=now()-interval '1 minute';
 for i in 1..60 loop
  o:=gen_random_uuid();
  insert into public.dtf_orders values(o,a,'delivered',100,10,110,'dtf',now());
  r:=nexus_rewards_private.reconcile(o);
  if (i%30=0 and r<>'coupon_issued') or (i%30<>0 and r<>'credited') then raise exception 'cycle %: %',i,r; end if;
  if nexus_rewards_private.reconcile(o)<>'already_recorded' then raise exception 'duplicate'; end if;
 end loop;
 if (select count(*) from nexus_rewards_private.coupons where client_id=a)<>2 then raise exception 'coupons'; end if;
 if (select count(*) from nexus_rewards_private.order_credits where client_id=a)<>60 then raise exception 'credit count'; end if;
 o:=gen_random_uuid();
 insert into public.dtf_orders values(o,b,'delivered',100,10,90,'uvdtf',now());
 if nexus_rewards_private.reconcile(o)<>'ineligible' then raise exception 'unpaid'; end if;
 update public.dtf_orders set amount_paid=110 where id=o;
 if nexus_rewards_private.reconcile(o)<>'credited' then raise exception 'late payment'; end if;
 update public.dtf_orders set status='cancelled' where id=o;
 if nexus_rewards_private.reconcile(o)<>'reversed' then raise exception 'reversal'; end if;
 g:=gen_random_uuid(); o:=gen_random_uuid(); o2:=gen_random_uuid();
 insert into nexus_group_private.groups values(g,b,'delivered',now());
 insert into public.dtf_orders values(o,b,'delivered',100,0,100,'dtf',now()),(o2,b,'delivered',200,0,200,'uvtpu',now());
 insert into nexus_group_private.members values(g,o),(g,o2);
 if nexus_rewards_private.reconcile(o)<>'credited' or nexus_rewards_private.reconcile(o2)<>'already_recorded' then raise exception 'group duplicate'; end if;
 if (select count(*) from nexus_rewards_private.order_credits where client_id=b and reversed_at is null)<>1 then raise exception 'group count'; end if;
 if nexus_rewards_private.discount(15000,20,15000)<>3000 then raise exception 'discount'; end if;
 if has_schema_privilege('authenticated','nexus_rewards_private','USAGE') then raise exception 'schema exposure'; end if;
 if has_function_privilege('authenticated','nexus_rewards_private.reconcile(uuid)','EXECUTE') then raise exception 'function exposure'; end if;
end $$;
select 'Rewards isolated validation passed' as result;


-- Authentication fixtures; no real accounts.
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
\ir read_api.sql
do $$
declare a uuid; b uuid; admin_id uuid:=gen_random_uuid(); out jsonb;
begin
 select client_id into a from nexus_rewards_private.coupons limit 1;
 select id into b from public.dtf_profiles where id<>a limit 1;
 insert into public.dtf_profiles values(admin_id,'admin',true);
 perform set_config('request.jwt.claim.sub',a::text,true);
 out:=public.dtf_rewards_my_snapshot();
 if jsonb_array_length(out->'coupons')<>2 then raise exception 'owner wallet'; end if;
 begin perform public.dtf_rewards_admin_summary(); raise exception 'client admin access'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',b::text,true);
 if jsonb_array_length(public.dtf_rewards_my_snapshot()->'coupons')<>0 then raise exception 'wallet leak'; end if;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 if (public.dtf_rewards_admin_summary()->>'issued')::int<>2 then raise exception 'admin summary'; end if;
 perform set_config('request.jwt.claim.sub','',true);
 begin perform public.dtf_rewards_my_snapshot(); raise exception 'anonymous access'; exception when insufficient_privilege then null; end;
 if has_function_privilege('anon','public.dtf_rewards_my_snapshot()','EXECUTE') then raise exception 'anon grant'; end if;
end $$;


create table public.dtf_notifications(id bigint generated always as identity primary key,user_id uuid,order_id uuid,title text,body text);
\ir event_api.sql
do $$
declare a uuid:=gen_random_uuid(); admin_id uuid; o uuid:=gen_random_uuid(); q uuid; owner_id uuid; v bigint; opened jsonb;
begin
 insert into public.dtf_profiles values(a,'client',true);
 select id into admin_id from public.dtf_profiles where role='admin' limit 1;
 update nexus_rewards_private.control set enabled=false;
 insert into public.dtf_orders values(o,a,'delivered',100,10,110,'dtf',now());
 if exists(select 1 from nexus_rewards_private.event_queue) then raise exception 'disabled queue';end if;
 update nexus_rewards_private.control set enabled=true,enabled_at=now()-interval '1 minute';
 update public.dtf_orders set amount_paid=90 where id=o;
 if nexus_rewards_private.process_events(10)<>1 then raise exception 'unpaid event';end if;
 if exists(select 1 from nexus_rewards_private.order_credits where client_id=a) then raise exception 'unpaid credited';end if;
 update public.dtf_orders set amount_paid=110 where id=o;
 if nexus_rewards_private.process_events(10)<>1 then raise exception 'payment event';end if;
 if (select count(*) from nexus_rewards_private.order_credits where client_id=a)<>1 or (select count(*) from public.dtf_notifications where user_id=a)<>1 then raise exception 'credit or notification missing';end if;
 update public.dtf_orders set amount_paid=111 where id=o;
 perform nexus_rewards_private.process_events(10);
 if (select count(*) from public.dtf_notifications where user_id=a)<>1 then raise exception 'notification duplicate';end if;
 update public.dtf_orders set status='cancelled' where id=o;
 perform nexus_rewards_private.process_events(10);
 if not exists(select 1 from nexus_rewards_private.order_credits where client_id=a and reversed_at is not null) then raise exception 'event reversal';end if;
 select id,client_id into q,owner_id from nexus_rewards_private.coupons limit 1;
 perform set_config('request.jwt.claim.sub',a::text,true);
 begin perform public.dtf_rewards_open_coupon(q);raise exception 'foreign coupon access';exception when insufficient_privilege then null;end;
 begin perform public.dtf_rewards_admin_settings(10,15,0,0,null,null,array['dtf'],'bad');raise exception 'client settings access';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 opened:=public.dtf_rewards_open_coupon(q);
 if public.dtf_rewards_open_coupon(q)<>opened then raise exception 'opening not idempotent';end if;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 v:=public.dtf_rewards_admin_settings(20,15,100,200,1000,90,array['dtf'],'test version');
 if (select target from nexus_rewards_private.settings where version=v)<>20 then raise exception 'settings';end if;
 if (select count(*) from nexus_rewards_private.coupons where settings_version=v)<>0 then raise exception 'old coupon changed';end if;
 if has_function_privilege('authenticated','nexus_rewards_private.process_events(int)','EXECUTE') then raise exception 'worker exposed';end if;
end $$;


\ir config_api.sql
do $$
declare u uuid; conf jsonb;
begin
 select id into u from public.dtf_profiles where role='admin' limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 conf:=public.dtf_rewards_admin_config();
 if (conf->>'target')::int<>20 or (conf->>'minimum_credit')::numeric<>100 or (conf->>'valid_days')::int<>90 then raise exception 'configuration snapshot';end if;
 select id into u from public.dtf_profiles where role='client' limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 begin perform public.dtf_rewards_admin_config();raise exception 'client config access';exception when insufficient_privilege then null;end;
 if has_function_privilege('anon','public.dtf_rewards_admin_config()','EXECUTE') then raise exception 'anonymous config';end if;
end $$;


-- Add representative production fields for reservation tests.
alter table public.dtf_orders add column order_source text not null default 'app',add column order_type text not null default 'print';
create table public.dtf_invoice_orders(invoice_id uuid not null,order_id uuid not null references public.dtf_orders(id),primary key(invoice_id,order_id));
\ir checkout_api.sql
do $$
declare a uuid; b uuid; q uuid; q2 uuid; o uuid:=gen_random_uuid(); o2 uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); v jsonb; first_id text;
begin
 select client_id into a from nexus_rewards_private.coupons limit 1;
 select id into b from public.dtf_profiles where id<>a and role='client' limit 1;
 select id into q from nexus_rewards_private.coupons where client_id=a and opened_at is not null limit 1;
 select id into q2 from nexus_rewards_private.coupons where client_id=a and id<>q limit 1;
 update nexus_rewards_private.coupons set opened_at=now() where id=q2;
 insert into public.dtf_orders(id,client_id,status,print_amount,delivery_fee,amount_paid,service_id) values(o,a,'new',15000,500,0,'dtf'),(o2,a,'new',10000,0,0,'dtf');
 perform set_config('request.jwt.claim.sub',a::text,true);
 v:=public.dtf_rewards_quote(o,q);
 if (v->>'discount')::numeric<>3000 or (v->>'total')::numeric<>12500 then raise exception 'quote includes delivery or uncapped wrong: %',v;end if;
 begin perform public.dtf_rewards_reserve(o,q);raise exception 'disabled reserve';exception when object_not_in_prerequisite_state then null;end;
 update nexus_rewards_private.control set financial_ready=true;
 perform set_config('request.jwt.claim.sub',b::text,true);
 begin perform public.dtf_rewards_quote(o,q);raise exception 'foreign quote';exception when insufficient_privilege then null;end;
 begin perform public.dtf_rewards_reserve(o,q);raise exception 'foreign reserve';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',a::text,true);
 v:=public.dtf_rewards_reserve(o,q);first_id:=v->>'reservation_id';
 if public.dtf_rewards_reserve(o,q)->>'reservation_id'<>first_id then raise exception 'not idempotent';end if;
 begin perform public.dtf_rewards_reserve(o2,q);raise exception 'double coupon';exception when invalid_parameter_value then null;end;
 begin perform public.dtf_rewards_reserve(o,q2);raise exception 'double order';exception when invalid_parameter_value then null;end;
 update public.dtf_orders set print_amount=18000 where id=o;
 if (public.dtf_rewards_quote(o,q)->>'discount')::numeric<>3600 then raise exception 'final quote not recalculated';end if;
 if (select print_amount from public.dtf_orders where id=o)<>18000 then raise exception 'price mutated';end if;
 update public.dtf_orders set status='cancelled' where id=o;
 if (select status from nexus_rewards_private.coupons where id=q)<>'available' then raise exception 'cancel release failed';end if;
 perform public.dtf_rewards_reserve(o2,q);
 if not public.dtf_rewards_cancel_reservation(o2) or public.dtf_rewards_cancel_reservation(o2) then raise exception 'withdrawal';end if;
 insert into public.dtf_invoice_orders values(gen_random_uuid(),o2);
 if (public.dtf_rewards_quote(o2,q)->>'reason')<>'invoice_already_created' then raise exception 'invoice guard';end if;
 delete from public.dtf_invoice_orders where order_id=o2;
 insert into nexus_group_private.groups values(g,a,'draft',now());
 insert into nexus_group_private.members values(g,o2);
 if (public.dtf_rewards_quote(o2,q)->>'reason')<>'group_requires_allocation' then raise exception 'group guard';end if;
 if nexus_rewards_private.discount(15000,20,null)<>3000 or nexus_rewards_private.discount(15000,20,1000)<>1000 then raise exception 'cap';end if;
 if has_function_privilege('anon','public.dtf_rewards_reserve(uuid,uuid)','EXECUTE') then raise exception 'anon reserve';end if;
 update nexus_rewards_private.control set financial_ready=false;
end $$;


-- Exact existing cutting-price behavior (production function reproduced as a fixture).
alter table public.dtf_orders add column opt_material text,add column opt_color text,add column opt_label text,
 add column opt_cut boolean not null default false,add column opt_cut_fee numeric not null default 0,add column cut_fee_applied numeric not null default 0;
create function public.dtf_order_cut_fee_trg() returns trigger language plpgsql as $$
declare base numeric; fee numeric;
begin
 new.opt_label:=nullif(concat_ws(' · ',case new.opt_material when 'clear' then 'ترانسبارون' when 'matte' then 'مات' when 'gloss' then 'بريون' end,new.opt_color,case when new.opt_cut then 'مع القصّ' end),'');
 if new.status in ('cancelled','rejected') then new.cut_fee_applied:=0;return new;end if;
 fee:=case when new.opt_cut then coalesce(new.opt_cut_fee,0) else 0 end;
 if tg_op='INSERT' then base:=coalesce(new.print_amount,0);
 elsif new.print_amount is distinct from old.print_amount then base:=coalesce(new.print_amount,0);
 elsif fee is distinct from old.cut_fee_applied then base:=coalesce(old.print_amount,0)-coalesce(old.cut_fee_applied,0);
 else return new;end if;
 new.print_amount:=base+fee;new.cut_fee_applied:=fee;return new;
end $$;
create trigger zzzz_zz_cut_fee before insert or update on public.dtf_orders for each row execute function public.dtf_order_cut_fee_trg();
\ir settlement_api.sql
do $$
declare a uuid;q uuid;q2 uuid;o uuid:=gen_random_uuid();o2 uuid:=gen_random_uuid();normal uuid:=gen_random_uuid(); row public.dtf_orders;v jsonb;
begin
 select client_id into a from nexus_rewards_private.coupons limit 1;
 select id into q from nexus_rewards_private.coupons where client_id=a and status='available' order by id limit 1;
 select id into q2 from nexus_rewards_private.coupons where client_id=a and status='available' and id<>q limit 1;
 if q is null or q2 is null then raise exception 'expected two test coupons';end if;
 update nexus_rewards_private.coupons set opened_at=now() where id in(q,q2);
 update nexus_rewards_private.control set enabled=true,financial_ready=true;
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.dtf_orders(id,client_id,status,print_amount,delivery_fee,amount_paid,service_id,opt_cut,opt_cut_fee) values(o,a,'new',10000,500,0,'dtf',true,200),(normal,a,'new',10000,500,0,'dtf',true,200),(o2,a,'new',10000,0,0,'dtf',false,0);
 perform public.dtf_rewards_reserve(o,q);
 select * into row from public.dtf_orders where id=o;
 if (row.reward_gross_amount,row.reward_discount_amount,row.print_amount,row.delivery_fee) is distinct from (10200::numeric,2040::numeric,8160::numeric,500::numeric) then raise exception 'net initial %',row;end if;
 update public.dtf_orders set print_amount=8160 where id=o;
 select * into row from public.dtf_orders where id=o;
 if (row.reward_gross_amount,row.reward_discount_amount,row.print_amount) is distinct from (8360::numeric,1672::numeric,6688::numeric) then raise exception 'equal old net reprice %',row;end if;
 update public.dtf_orders set opt_cut_fee=300 where id=o;
 select * into row from public.dtf_orders where id=o;
 if (row.reward_gross_amount,row.reward_discount_amount,row.print_amount) is distinct from (8460::numeric,1692::numeric,6768::numeric) then raise exception 'cut reprice %',row;end if;
 update public.dtf_orders set status='ready_pickup' where id=o;
 update public.dtf_orders set amount_paid=1000 where id=o;
 begin update public.dtf_orders set print_amount=9000 where id=o;raise exception 'paid reprice accepted';exception when object_not_in_prerequisite_state then null;end;
 update public.dtf_orders set status='delivered',amount_paid=7268 where id=o;
 if (select status from nexus_rewards_private.coupons where id=q)<>'used' then raise exception 'settlement not used';end if;
 if (select discount_amount from nexus_rewards_private.redemptions where coupon_id=q and status='used')<>1692 then raise exception 'settlement amount';end if;
 update public.dtf_orders set amount_paid=7000 where id=o;
 if not exists(select 1 from nexus_rewards_private.audit_log where action='redemption_review' and reason='payment_reversed' and details->>'order_id'=o::text) then raise exception 'missing refund review';end if;
 perform public.dtf_rewards_reserve(o2,q2);
 if (select print_amount from public.dtf_orders where id=o2)<>8000 then raise exception 'second net';end if;
 if not public.dtf_rewards_cancel_reservation(o2) then raise exception 'withdrawal failed';end if;
 if (select print_amount from public.dtf_orders where id=o2)<>10000 then raise exception 'gross not restored';end if;
 perform public.dtf_rewards_reserve(o2,q2);
 update public.dtf_orders set status='cancelled',print_amount=500 where id=o2;
 if (select print_amount from public.dtf_orders where id=o2)<>500 or (select status from nexus_rewards_private.coupons where id=q2)<>'available' then raise exception 'cancel fee or release';end if;
 update public.dtf_orders set opt_cut_fee=300 where id=normal;
 if (select print_amount from public.dtf_orders where id=normal)<>10300 or (select reward_gross_amount from public.dtf_orders where id=normal) is not null then raise exception 'normal orders changed';end if;
 update nexus_rewards_private.control set financial_ready=false;
end $$;


alter table public.dtf_profiles add column full_name text,add column client_code text;
\ir campaign_api.sql
do $$
declare adm uuid; a uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); o2 uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); award_req uuid:=gen_random_uuid(); c uuid; cver bigint; oldver bigint; q uuid; v jsonb;
begin
 select id into adm from public.dtf_profiles where role='admin' limit 1;
 insert into public.dtf_profiles(id,role,active,full_name,client_code) values(a,'client',true,'Fixture Client','TEST123');
 update nexus_rewards_private.control set enabled=true,financial_ready=true;
 perform set_config('request.jwt.claim.sub',adm::text,true);
 oldver:=nexus_rewards_private.effective_settings();
 c:=public.dtf_rewards_campaign_create(req,'Test campaign',now()-interval '1 minute',now()+interval '1 day',2,25,'test');
 if public.dtf_rewards_campaign_create(req,'Test campaign',now()-interval '1 minute',now()+interval '1 day',2,25,'test')<>c then raise exception 'campaign idempotence';end if;
 cver:=nexus_rewards_private.effective_settings();
 if cver=oldver then raise exception 'campaign not effective';end if;
 begin perform public.dtf_rewards_campaign_create(gen_random_uuid(),'Overlap',now(),now()+interval '2 days',2,25,'test');raise exception 'overlap accepted';exception when exclusion_violation then null;end;
 insert into public.dtf_orders(id,client_id,status,print_amount,delivery_fee,amount_paid,service_id) values(o,a,'delivered',1000,0,1000,'dtf');
 if nexus_rewards_private.reconcile(o)<>'credited' then raise exception 'campaign credit';end if;
 if not public.dtf_rewards_campaign_cancel(c,'test cancellation') then raise exception 'campaign cancel';end if;
 if nexus_rewards_private.effective_settings()<>oldver then raise exception 'campaign settings not restored';end if;
 insert into public.dtf_orders(id,client_id,status,print_amount,delivery_fee,amount_paid,service_id) values(o2,a,'delivered',1000,0,1000,'dtf');
 if nexus_rewards_private.reconcile(o2)<>'coupon_issued' then raise exception 'campaign open cycle lost';end if;
 if not exists(select 1 from nexus_rewards_private.coupons where client_id=a and settings_version=cver) then raise exception 'campaign coupon version';end if;
 q:=public.dtf_rewards_admin_award(award_req,a,'test exceptional award');
 if public.dtf_rewards_admin_award(award_req,a,'test exceptional award')<>q then raise exception 'manual duplicate';end if;
 if not public.dtf_rewards_admin_revoke(q,'test revoke') or public.dtf_rewards_admin_revoke(q,'again') then raise exception 'revoke';end if;
 v:=public.dtf_rewards_admin_catalog(a);
 if jsonb_array_length(v->'campaigns')<>1 or jsonb_array_length(v->'coupons')<>2 then raise exception 'catalog';end if;
 if jsonb_array_length(public.dtf_rewards_admin_clients('TEST123'))<>1 then raise exception 'client search';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 begin perform public.dtf_rewards_admin_award(gen_random_uuid(),a,'client abuse');raise exception 'client award';exception when insufficient_privilege then null;end;
 begin perform public.dtf_rewards_admin_catalog(a);raise exception 'client catalog';exception when insufficient_privilege then null;end;
 update nexus_rewards_private.control set financial_ready=false;
end $$;


-- Stub only the existing file-validated submit RPC to test transaction composition.
create table nexus_group_private.single_order_requests(client_id uuid not null,request_id uuid not null,order_id uuid not null unique,submitted_at timestamptz,primary key(client_id,request_id));
create function public.dtf_submit_order_v2(p_order uuid,p_request uuid) returns void language plpgsql as $$
begin
 if current_setting('test.submit_fail',true)='yes' then raise exception 'fixture file validation failure';end if;
 update nexus_group_private.single_order_requests set submitted_at=now() where order_id=p_order and request_id=p_request and client_id=auth.uid();
 if not found then raise exception 'fixture invalid request';end if;
 update public.dtf_orders set status='ready_to_print' where id=p_order;
end $$;
\ir submit_api.sql
do $$
declare adm uuid;a uuid;q uuid;o uuid:=gen_random_uuid();req uuid:=gen_random_uuid();v jsonb;opened jsonb;
begin
 select id into adm from public.dtf_profiles where role='admin' limit 1;
 select id into a from public.dtf_profiles where full_name='Fixture Client' limit 1;
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform public.dtf_rewards_admin_set_enabled(false,'pause');
 begin perform public.dtf_rewards_admin_set_enabled(true,'unsafe');raise exception 'activation bypass';exception when object_not_in_prerequisite_state then null;end;
 update nexus_rewards_private.control set financial_ready=true;
 if not public.dtf_rewards_admin_set_enabled(true,'test activation') then raise exception 'activation';end if;
 q:=public.dtf_rewards_admin_award(gen_random_uuid(),a,'test checkout');
 v:=public.dtf_rewards_historical_preview(a);
 if (v->>'automatic_grants')::boolean then raise exception 'historical auto grant';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 opened:=public.dtf_rewards_open_coupon(q);
 if not (opened->>'first_opened')::boolean then raise exception 'first open';end if;
 if (public.dtf_rewards_open_coupon(q)->>'first_opened')::boolean then raise exception 'repeated open animation';end if;
 insert into public.dtf_orders(id,client_id,status,print_amount,delivery_fee,amount_paid,service_id) values(o,a,'new',10000,500,0,'dtf');
 insert into nexus_group_private.single_order_requests values(a,req,o,null);
 perform set_config('test.submit_fail','yes',true);
 begin perform public.dtf_rewards_submit_order(o,req,q);raise exception 'submission unexpectedly succeeded';exception when raise_exception then if sqlerrm<>'fixture file validation failure' then raise;end if;end;
 if (select status from nexus_rewards_private.coupons where id=q)<>'available' or (select print_amount from public.dtf_orders where id=o)<>10000 then raise exception 'rollback failed';end if;
 perform set_config('test.submit_fail','no',true);
 v:=public.dtf_rewards_submit_order(o,req,q);
 if (v->>'print_amount')::numeric<>9000 or v->>'status'<>'ready_to_print' then raise exception 'atomic discounted submit %',v;end if;
 if public.dtf_rewards_submit_order(o,req,q)->>'id'<>o::text then raise exception 'submit retry';end if;
 if (select count(*) from nexus_rewards_private.redemptions where order_id=o and status='reserved')<>1 then raise exception 'duplicate reservation';end if;
 if has_function_privilege('authenticated','public.dtf_rewards_reserve(uuid,uuid)','EXECUTE') then raise exception 'standalone reservation exposure';end if;
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform public.dtf_rewards_admin_set_enabled(false,'test pause');
 update nexus_rewards_private.control set financial_ready=false;
end $$;


-- Representative invoice/shipping schema for executing the actual ERP functions.
alter table public.dtf_orders add column code bigint default 1,add column billed_meters numeric default 1,add column final_length_cm numeric,add column estimated_length_cm numeric default 100,add column price_per_meter numeric default 1000,add column delivery_mode text default 'pickup',add column ship_fee numeric,add column ship_wilaya_code int,add column ship_commune text;
alter table public.dtf_profiles add column phone text,add column wilaya text,add column commune text,add column address text;
alter table public.dtf_invoice_orders add column free_redo boolean not null default false;
create table public.dtf_invoices(id uuid primary key,client_id uuid,status text,tva_enabled boolean,tva_rate numeric);
create table public.dtf_invoice_lines(id bigint,invoice_id uuid,label text,amount numeric);
create table public.dtf_services(id text primary key,name text);insert into public.dtf_services values('dtf','DTF');
create table public.dtf_order_images(order_id uuid,file_name text,created_at timestamptz);
create table public.dtf_settings(id int,free_ship_min numeric);insert into public.dtf_settings values(1,8000);
create table public.dtf_ship_communes(wilaya_code int,name text,desk numeric,home numeric);
create table public.dtf_ship_rates(wilaya_code int,desk numeric,home numeric);
create function public.dtf_is_staff_admin() returns boolean language sql stable as $$select exists(select 1 from public.dtf_profiles where id=auth.uid() and role='admin')$$;
create function public.dtf_order_fingerprint(uuid) returns text language sql immutable as $$select '#'$$;
\ir erp_bridge.sql
do $$
declare adm uuid;a uuid;o uuid;d jsonb; inv uuid:=gen_random_uuid();old_net numeric;new_order uuid:=gen_random_uuid();
begin
 select id into adm from public.dtf_profiles where role='admin' limit 1;
 select id,client_id,print_amount into o,a,old_net from public.dtf_orders where reward_gross_amount is not null and status='delivered' limit 1;
 if o is null then raise exception 'settled reward fixture missing';end if;
 perform set_config('request.jwt.claim.sub',adm::text,true);
 update public.dtf_orders set delivery_mode='home',ship_fee=500 where id=o;
 if public.dtf_ship_fee_for(o)<>0 then raise exception 'free shipping must use gross';end if;
 insert into public.dtf_invoices values(inv,a,'draft',true,19);
 insert into public.dtf_invoice_orders(invoice_id,order_id) values(inv,o);
 d:=public.dtf_invoice_detail(inv);
 if (d->'orders'->0->>'print_amount')::numeric<>old_net or (d->'totals'->>'reward_discount_amount')::numeric<=0 then raise exception 'invoice breakdown %',d;end if;
 if (d->'totals'->>'total')::numeric<>round((old_net+500)*1.19,2) then raise exception 'invoice TVA net';end if;
 begin update public.dtf_invoice_orders set free_redo=true where order_id=o;raise exception 'free reprint stacking';exception when object_not_in_prerequisite_state then null;end;
 update public.dtf_invoices set status='locked' where id=inv;
 begin update public.dtf_orders set status='cancelled',print_amount=500 where id=o;raise exception 'locked invoice cancellation';exception when object_not_in_prerequisite_state then null;end;
 if (select status from public.dtf_orders where id=o)<>'delivered' then raise exception 'locked invoice mutated';end if;
 insert into public.dtf_orders(id,client_id,status,print_amount,delivery_fee,amount_paid,service_id) values(new_order,a,'new',1000,100,0,'dtf');
 insert into public.dtf_invoice_orders(invoice_id,order_id,free_redo) values(inv,new_order,true);
 if not exists(select 1 from public.dtf_invoice_orders where order_id=new_order and free_redo) then raise exception 'legacy invoice path changed';end if;
end $$;


-- Group fixture for atomic integration: the normal group submit RPC must validate files.
create function nexus_group_private.snapshot(p_group uuid) returns jsonb language sql stable as $$select jsonb_build_object('id',id,'state',state) from nexus_group_private.groups where id=p_group$$;
create function public.dtf_group_submit(p_group uuid) returns jsonb language plpgsql as $$
begin
 if current_setting('test.group_fail',true)='yes' then raise exception 'fixture group file validation';end if;
 update nexus_group_private.groups set state='submitted' where id=p_group and client_id=auth.uid() and state='draft';
 if not found then raise exception 'invalid group';end if;
 update public.dtf_orders set status='ready_to_print' where id in(select order_id from nexus_group_private.members where group_id=p_group);
 return nexus_group_private.snapshot(p_group);
end $$;
\ir group_api.sql
do $$
declare adm uuid; a uuid:=gen_random_uuid();b uuid;q uuid;g uuid:=gen_random_uuid();g2 uuid:=gen_random_uuid();o1 uuid:=gen_random_uuid();o2 uuid:=gen_random_uuid();o3 uuid:=gen_random_uuid();o4 uuid:=gen_random_uuid();v jsonb;inv uuid:=gen_random_uuid();
begin
 select id into adm from public.dtf_profiles where role='admin' limit 1;
 select id into b from public.dtf_profiles where role='client' limit 1;
 insert into public.dtf_profiles(id,role,active,full_name,client_code) values(a,'client',true,'Group fixture','GROUPTEST');
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform public.dtf_rewards_admin_settings(30,20,0,1000,1500,30,array['dtf','uvdtf'],'group fixture');
 update nexus_rewards_private.control set enabled=true,financial_ready=true;
 q:=public.dtf_rewards_admin_award(gen_random_uuid(),a,'group fixture');
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.dtf_rewards_open_coupon(q);
 insert into nexus_group_private.groups(id,client_id,state) values(g,a,'draft'),(g2,a,'draft');
 insert into public.dtf_orders(id,client_id,status,print_amount,delivery_fee,amount_paid,service_id) values(o1,a,'new',4000,0,0,'dtf'),(o2,a,'new',6000,0,0,'uvdtf'),(o3,a,'new',1000,0,0,'dtf'),(o4,a,'new',1000,0,0,'uvdtf');
 insert into nexus_group_private.members values(g,o1),(g,o2),(g2,o3),(g2,o4);
 if (public.dtf_rewards_group_quote(g,q)->>'discount')::numeric<>1500 then raise exception 'global cap';end if;
 perform set_config('test.group_fail','yes',true);
 begin perform public.dtf_rewards_group_submit(g,q);raise exception 'group submit accepted';exception when raise_exception then if sqlerrm<>'fixture group file validation' then raise;end if;end;
 if (select status from nexus_rewards_private.coupons where id=q)<>'available' then raise exception 'group rollback';end if;
 perform set_config('test.group_fail','no',true);
 perform public.dtf_rewards_group_submit(g,q);
 perform public.dtf_rewards_group_submit(g,q);
 begin perform public.dtf_rewards_group_submit(g2,q);raise exception 'double group use';exception when invalid_parameter_value then null;end;
 begin update public.dtf_orders set amount_paid=100 where id=o1;raise exception 'early payment';exception when object_not_in_prerequisite_state then null;end;
 if nexus_rewards_private.finalize_group(g)<>'waiting' then raise exception 'early finalize';end if;
 update public.dtf_orders set print_amount=5000 where id=o1;
 update public.dtf_orders set status='ready_pickup' where id in(o1,o2);
 if nexus_rewards_private.finalize_group(g)<>'allocated' then raise exception 'allocation';end if;
 if (select sum(print_amount) from public.dtf_orders where id in(o1,o2))<>9500 then raise exception 'group net';end if;
 if (select sum(reward_discount_amount) from public.dtf_orders where id in(o1,o2))<>1500 then raise exception 'group cap allocation';end if;
 if nexus_rewards_private.finalize_group(g)<>'allocated' then raise exception 'allocation retry';end if;
 begin update public.dtf_orders set print_amount=7000 where id=o1;raise exception 'allocated reprice';exception when object_not_in_prerequisite_state then null;end;
 update public.dtf_orders set amount_paid=print_amount,status='delivered' where id in(o1,o2);
 update nexus_group_private.groups set state='delivered' where id=g;
 if nexus_rewards_private.finalize_group(g)<>'used' then raise exception 'group settlement result';end if;
 if (select status from nexus_rewards_private.coupons where id=q)<>'used' then raise exception 'group coupon settlement state';end if;
 if has_function_privilege('authenticated','nexus_rewards_private.finalize_group(uuid)','EXECUTE') or has_function_privilege('anon','public.dtf_rewards_group_submit(uuid,uuid)','EXECUTE') then raise exception 'group api exposure';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 begin perform public.dtf_rewards_group_quote(g,q);raise exception 'group owner leak';exception when insufficient_privilege then null;end;
 update nexus_rewards_private.control set enabled=false,financial_ready=false;
end $$;

do $$
declare adm uuid;a uuid;q uuid;g uuid:=gen_random_uuid();o1 uuid:=gen_random_uuid();o2 uuid:=gen_random_uuid();g2 uuid:=gen_random_uuid();o3 uuid:=gen_random_uuid();o4 uuid:=gen_random_uuid();n int;v jsonb;
begin
 select id into adm from public.dtf_profiles where role='admin' limit 1;
 select id into a from public.dtf_profiles where client_code='GROUPTEST';
 update nexus_rewards_private.control set enabled=true,financial_ready=true;
 perform set_config('request.jwt.claim.sub',adm::text,true);
 q:=public.dtf_rewards_admin_award(gen_random_uuid(),a,'group cancellation test');
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.dtf_rewards_open_coupon(q);
 insert into nexus_group_private.groups(id,client_id,state) values(g,a,'draft'),(g2,a,'draft');
 insert into public.dtf_orders(id,client_id,status,print_amount,delivery_fee,amount_paid,service_id) values(o1,a,'new',1000,0,0,'dtf'),(o2,a,'new',2000,0,0,'uvdtf'),(o3,a,'new',1000,0,0,'dtf'),(o4,a,'new',2000,0,0,'uvdtf');
 insert into nexus_group_private.members values(g,o1),(g,o2),(g2,o3),(g2,o4);
 perform public.dtf_rewards_group_submit(g,q);
 update public.dtf_orders set status='cancelled' where id=o1;
 n:=nexus_rewards_private.process_group_rewards(10);
 if n<>1 then raise exception 'group cancellation worker %',n;end if;
 if (select status from nexus_rewards_private.coupons where id=q)<>'available' then raise exception 'cancelled group coupon not restored';end if;
 perform public.dtf_rewards_group_submit(g2,q);
 update public.dtf_orders set print_amount=400,status='ready_pickup' where id in(o3,o4);
 n:=nexus_rewards_private.process_group_rewards(10);
 if n<>1 then raise exception 'minimum release worker %',n;end if;
 if (select status from nexus_rewards_private.coupons where id=q)<>'available' then raise exception 'final minimum coupon not restored';end if;
 if exists(select 1 from public.dtf_orders where id in(o3,o4) and reward_discount_amount<>0) then raise exception 'ineligible group discount';end if;
 if has_function_privilege('authenticated','nexus_rewards_private.process_group_rewards(int)','EXECUTE') then raise exception 'group worker exposed';end if;
 update nexus_rewards_private.control set enabled=false,financial_ready=false;
end $$;


-- Production-shape group snapshot fixture and push stub (no network or real customer).
alter table nexus_group_private.groups add column bon_at timestamptz;
alter table nexus_group_private.members add column position int not null default 1,add column expected_files int not null default 1;
alter table public.dtf_orders add column order_kind text default 'design';
create schema nexus_push_private;
create table nexus_push_private.test_events(user_id uuid,app text,kind text);
create function nexus_push_private.personal_event(u uuid,a text,k text) returns void language plpgsql as $$
begin insert into nexus_push_private.test_events values(u,a,k);end $$;
\ir group_bridge.sql
do $$
declare adm uuid;a uuid;q uuid;g uuid:=gen_random_uuid();o1 uuid:=gen_random_uuid();o2 uuid:=gen_random_uuid();req uuid:=gen_random_uuid();s jsonb;n int;
begin
 select id into adm from public.dtf_profiles where role='admin' limit 1;
 select id into a from public.dtf_profiles where client_code='GROUPTEST';
 if (select group_ready from nexus_rewards_private.control) then raise exception 'group gate default';end if;
 update nexus_rewards_private.control set enabled=true,financial_ready=true;
 perform set_config('request.jwt.claim.sub',adm::text,true);
 q:=public.dtf_rewards_admin_award(req,a,'push and group release test');
 if public.dtf_rewards_admin_award(req,a,'push and group release test')<>q then raise exception 'manual retry';end if;
 if (select count(*) from nexus_push_private.test_events where user_id=a and kind='reward_earned')<>1 then raise exception 'push duplicate';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.dtf_rewards_open_coupon(q);
 insert into nexus_group_private.groups(id,client_id,state) values(g,a,'draft');
 insert into public.dtf_orders(id,client_id,status,print_amount,delivery_fee,amount_paid,service_id) values(o1,a,'new',4000,0,0,'dtf'),(o2,a,'new',6000,0,0,'uvdtf');
 insert into nexus_group_private.members(group_id,order_id,position) values(g,o1,1),(g,o2,2);
 begin perform public.dtf_rewards_group_submit(g,q);raise exception 'disabled group accepted';exception when object_not_in_prerequisite_state then null;end;
 if (public.dtf_rewards_my_snapshot()->>'group_ready')::boolean then raise exception 'wallet gate';end if;
 update nexus_rewards_private.control set group_ready=true;
 perform public.dtf_rewards_group_submit(g,q);
 update public.dtf_orders set status='ready_pickup' where id in(o1,o2);
 s:=nexus_group_private.snapshot(g);
 if (s->>'ready')::boolean or not (s->>'production_ready')::boolean or s->>'reward_status'<>'reserved' then raise exception 'pending snapshot %',s;end if;
 n:=nexus_rewards_private.process_group_rewards(10);
 if n<>1 then raise exception 'allocation worker';end if;
 s:=nexus_group_private.snapshot(g);
 if not (s->>'ready')::boolean or (s->>'total')::numeric<>8500 or (s->>'reward_discount_amount')::numeric<>1500 then raise exception 'final snapshot %',s;end if;
 if (select count(*) from nexus_push_private.test_events where user_id=a and kind='reward_group_final')<>1 then raise exception 'group push missing';end if;
 begin perform public.dtf_rewards_admin_release_group(g,'client unauthorized');raise exception 'unauthorized release';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform public.dtf_rewards_admin_release_group(g,'cancel before payment');
 if (select sum(print_amount) from public.dtf_orders where id in(o1,o2))<>10000 then raise exception 'gross not restored';end if;
 if (select status from nexus_rewards_private.coupons where id=q)<>'available' then raise exception 'release coupon';end if;
 if exists(select 1 from public.dtf_orders where id in(o1,o2) and (reward_discount_amount<>0 or reward_gross_amount is not null)) then raise exception 'release metadata';end if;
 update nexus_rewards_private.control set enabled=false,financial_ready=false,group_ready=false;
end $$;


-- Email fixture uses only non-deliverable test addresses. No network requests in SQL.
create role service_role nologin;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
alter table public.dtf_profiles add column auth_user_id uuid;
\ir email_api.sql
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();q uuid;q2 uuid;q3 uuid;v jsonb;job record;ver bigint;
begin
 insert into auth.users values(a,'qa@example.invalid',now()),(b,'qa2@example.invalid',null);
 insert into public.dtf_profiles(id,role,active,full_name,client_code,auth_user_id) values(a,'client',true,'QA email','EMAILQA',a),(b,'client',true,'QA unverified','EMAILQA2',b);
 select settings_version into ver from nexus_rewards_private.control where singleton;
 perform set_config('request.jwt.claim.sub',a::text,true);
 v:=public.dtf_rewards_email_set(true);
 if not (v->>'opted_in')::boolean then raise exception 'Email preference';end if;
 update nexus_rewards_private.control set enabled=true;
 insert into nexus_rewards_private.coupons(client_id,settings_version) values(a,ver) returning id into q;
 if exists(select 1 from nexus_rewards_private.email_outbox where coupon_id=q) then raise exception 'Email disabled default';end if;
 update nexus_rewards_private.control set email_ready=true;
 insert into nexus_rewards_private.coupons(client_id,settings_version) values(a,ver) returning id into q2;
 if (select count(*) from nexus_rewards_private.email_outbox where coupon_id=q2)<>1 then raise exception 'Email queue';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 begin perform public.dtf_rewards_email_set(true);raise exception 'Unverified consent';exception when invalid_parameter_value then null;end;
 if has_function_privilege('authenticated','public.dtf_rewards_email_claim(integer)','EXECUTE') or has_function_privilege('anon','public.dtf_rewards_email_finish(uuid,uuid,text,text)','EXECUTE') then raise exception 'Email outbox access';end if;
 select * into job from public.dtf_rewards_email_claim(5);
 if job.recipient<>'qa@example.invalid' or job.id is null then raise exception 'Email claim';end if;
 if exists(select 1 from public.dtf_rewards_email_claim(5)) then raise exception 'Duplicate email claim';end if;
 if public.dtf_rewards_email_finish(job.id,gen_random_uuid(),'accepted','fake') then raise exception 'Bad lease accepted';end if;
 if not public.dtf_rewards_email_finish(job.id,job.claim_token,'accepted','fixture') then raise exception 'Email completion';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into nexus_rewards_private.coupons(client_id,settings_version) values(a,ver) returning id into q3;
 perform public.dtf_rewards_email_set(false);
 if exists(select 1 from public.dtf_rewards_email_claim(5)) then raise exception 'Opt-out send';end if;
 if (select status from nexus_rewards_private.email_outbox where coupon_id=q3)<>'skipped' then raise exception 'Opt-out queue';end if;
 update nexus_rewards_private.control set enabled=false,email_ready=false;
end $$;

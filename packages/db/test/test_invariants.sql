-- Run after 001_core.sql on an empty database, as a superuser. Any failed expectation aborts.
\set ON_ERROR_STOP on
set client_min_messages = notice;

create function public.expect_error(p_sql text, p_label text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    set constraints all immediate;
  exception when others then
    raise notice 'PASS %  (%)', p_label, sqlerrm;
    return;
  end;
  raise exception 'FAIL %: statement was allowed', p_label;
end $$;
grant execute on function public.expect_error(text, text) to erp_app, erp_admin, erp_auth;
select app.create_gl_partition(2026);

insert into tenant (id, slug, name) values
 ('00000000-0000-0000-0000-00000000000a','a','Alpha'),
 ('00000000-0000-0000-0000-00000000000b','b','Beta');
insert into app_user (id, email, name) values
 ('00000000-0000-0000-0000-000000000001','o@a.test','Owner A'),
 ('00000000-0000-0000-0000-000000000002','o@b.test','Owner B');

set role erp_app;
set app.tenant_id = '00000000-0000-0000-0000-00000000000a';
insert into company (tenant_id,id,name,country,currency) values (app.tenant_id(),'00000000-0000-0000-0000-0000000000c1','Alpha Co','IN','INR');
insert into membership (tenant_id,id,user_id,status) values (app.tenant_id(),'00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-000000000001','active');
insert into party (tenant_id,id,code,name,is_customer) values (app.tenant_id(),'00000000-0000-0000-0000-0000000000e1','C1','Customer One',true);
insert into item (tenant_id,id,code,name,kind,stock_uom) values (app.tenant_id(),'00000000-0000-0000-0000-0000000000f1','I1','Item One','goods','Nos');
insert into account (tenant_id,id,company_id,code,name,root_type,currency) values
 (app.tenant_id(),'00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-0000000000c1','1100','Receivable','asset','INR'),
 (app.tenant_id(),'00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-0000000000c1','4100','Sales','income','INR');
insert into number_series (tenant_id,company_id,key,fiscal_label,prefix) values (app.tenant_id(),'00000000-0000-0000-0000-0000000000c1','sales_invoice','2026-27','INV/26-27/');

-- balanced voucher is accepted
begin;
insert into gl_entry (tenant_id,company_id,posting_date,account_id,debit,currency,voucher_type,voucher_id) values
 (app.tenant_id(),'00000000-0000-0000-0000-0000000000c1','2026-12-07','00000000-0000-0000-0000-000000000101',100,'INR','journal','00000000-0000-0000-0000-000000000201');
insert into gl_entry (tenant_id,company_id,posting_date,account_id,credit,currency,voucher_type,voucher_id) values
 (app.tenant_id(),'00000000-0000-0000-0000-0000000000c1','2026-12-07','00000000-0000-0000-0000-000000000102',100,'INR','journal','00000000-0000-0000-0000-000000000201');
commit;

select expect_error($q$insert into gl_entry (tenant_id,company_id,posting_date,account_id,debit,currency,voucher_type,voucher_id)
 values (app.tenant_id(),'00000000-0000-0000-0000-0000000000c1','2026-12-07','00000000-0000-0000-0000-000000000101',5,'INR','journal',uuidv7())$q$, 'unbalanced voucher rejected');
select expect_error($q$update gl_entry set debit = 1$q$, 'ledger cannot be updated');
select expect_error($q$delete from gl_entry$q$, 'ledger cannot be deleted');
select expect_error($q$select * from gl_entry_2026$q$, 'partition cannot be read around row security');
do $$ begin
  assert (select count(*) from app_user) = 1;
  raise notice 'PASS app sees only users of its own tenant';
end $$;

do $$ begin
  assert app.next_number('00000000-0000-0000-0000-0000000000c1','sales_invoice','2026-27') = 'INV/26-27/00001';
  raise notice 'PASS number series';
end $$;

insert into sales_invoice (tenant_id,id,company_id,customer_id,posting_date,currency,owner_membership_id)
 values (app.tenant_id(),'00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000e1','2026-12-07','INR','00000000-0000-0000-0000-0000000000d1');
insert into sales_invoice_line (tenant_id,invoice_id,seq,item_id,qty,uom,rate,net_amount)
 values (app.tenant_id(),'00000000-0000-0000-0000-000000000301',1,'00000000-0000-0000-0000-0000000000f1',1,'Nos',100,100);
update sales_invoice set state='posted', number='INV/26-27/00002', grand_total=100, outstanding=100 where id='00000000-0000-0000-0000-000000000301';
update sales_invoice set outstanding = 0 where id='00000000-0000-0000-0000-000000000301';
select expect_error($q$update sales_invoice set grand_total = 1$q$, 'posted invoice cannot be edited');
select expect_error($q$update sales_invoice_line set rate = 1$q$, 'posted invoice line cannot be edited');
select expect_error($q$delete from sales_invoice$q$, 'posted invoice cannot be deleted');

-- second tenant sees nothing and cannot reference tenant A
set app.tenant_id = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert (select count(*) from party) = 0 and (select count(*) from gl_entry) = 0 and (select count(*) from sales_invoice) = 0;
  assert (select count(*) from tenant) = 1;
  raise notice 'PASS tenant B reads nothing of tenant A';
end $$;
select expect_error($q$insert into party (tenant_id,code,name) values ('00000000-0000-0000-0000-00000000000a','X','X')$q$, 'cannot write into another tenant');
select expect_error($q$insert into address (tenant_id,party_id,kind,line1,country) values (app.tenant_id(),'00000000-0000-0000-0000-0000000000e1','billing','x','IN')$q$, 'cannot reference another tenant row');

reset app.tenant_id;
do $$ begin assert (select count(*) from party) = 0; raise notice 'PASS no tenant set means no rows'; end $$;

reset role;
set role erp_auth;
select expect_error($q$select * from party$q$, 'sign-in role cannot read business data');
reset role;
set role erp_admin;
do $$ begin assert (select count(*) from party) = 1; raise notice 'PASS platform admin sees all tenants'; end $$;
select expect_error($q$delete from audit_event$q$, 'admin cannot delete audit');
select expect_error($q$update gl_entry set debit = 1$q$, 'admin cannot edit ledger');
reset role;

do $$ declare bad text; begin
  select string_agg(c.relname, ', ') into bad from pg_class c
   join pg_namespace n on n.oid=c.relnamespace and n.nspname='public'
   join pg_attribute a on a.attrelid=c.oid and a.attname='tenant_id' and not a.attisdropped
   where c.relkind in ('r','p') and not c.relispartition and not (c.relrowsecurity and c.relforcerowsecurity);
  assert bad is null, 'tables without forced RLS: ' || bad;
  raise notice 'PASS every tenant table has forced row security';
end $$;
\echo ALL INVARIANTS PASSED

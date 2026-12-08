-- Runs after test_invariants.sql (needs tenants a and b).
\set ON_ERROR_STOP on
insert into outbox (tenant_id, topic, payload) values
 ('00000000-0000-0000-0000-00000000000a','t','{}'), ('00000000-0000-0000-0000-00000000000b','t','{}');
insert into scheduled_task (tenant_id, job_type, cron, next_run_at) values
 ('00000000-0000-0000-0000-00000000000a','t','* * * * *',now()), ('00000000-0000-0000-0000-00000000000b','t','* * * * *',now());
set role erp_app;
set app.tenant_id = '';
do $$ begin
  if (select count(*) from outbox) <> 0 then raise exception 'FAIL: outbox visible without tenant'; end if;
  if (select count(distinct tenant_id) from app.pending_outbox(10)) <> 2 then raise exception 'FAIL: relay cannot see both tenants'; end if;
  if (select count(distinct tenant_id) from app.due_tasks(10)) <> 2 then raise exception 'FAIL: dispatcher cannot see both tenants'; end if;
  raise notice 'PASS relay function returns ids across tenants only';
end $$;
reset role;
set role erp_auth;
select public.expect_error('select * from app.pending_outbox(1)', 'erp_auth cannot call relay function');

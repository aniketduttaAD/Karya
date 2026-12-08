-- Cross-tenant lookups for the relay and dispatcher. They return ids only;
-- the caller then opens a tenant unit of work to read the row.
create function app.pending_outbox(p_limit int)
returns table (tenant_id uuid, id uuid)
language sql security definer set search_path = pg_catalog, public
as $$
  select o.tenant_id, o.id from outbox o
  where o.published_at is null and o.available_at <= now()
  order by o.available_at limit least(greatest(p_limit, 0), 1000)
$$;

create function app.due_tasks(p_limit int)
returns table (tenant_id uuid, job_type text)
language sql security definer set search_path = pg_catalog, public
as $$
  select s.tenant_id, s.job_type from scheduled_task s
  where s.enabled and s.next_run_at <= now()
  order by s.next_run_at limit least(greatest(p_limit, 0), 1000)
$$;

revoke execute on function app.pending_outbox(int), app.due_tasks(int) from public;
grant execute on function app.pending_outbox(int), app.due_tasks(int) to erp_app;

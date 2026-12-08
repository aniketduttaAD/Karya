-- 001 sketched these tables before anything used them. Replaced here; stops if any holds a row.
do $$ begin
  if exists (select 1 from ai_policy) or exists (select 1 from ai_conversation) or exists (select 1 from ai_action_request)
  then raise exception 'AI tables are not empty'; end if;
end $$;
drop table ai_action_request, ai_message, ai_conversation, ai_policy;

-- Platform columns are written by staff, tenant_ columns by the business. AI needs both to say yes.
create table ai_policy (
  tenant_id uuid primary key references tenant,
  chat boolean not null default true,
  mcp boolean not null default true,
  groups text[] not null default '{identity,platform}',
  max_risk text not null default 'commit' check (max_risk in ('read','draft','commit')),
  daily_tokens integer not null default 200000 check (daily_tokens >= 0),
  killed boolean not null default false,
  tenant_chat boolean not null default false,
  tenant_mcp boolean not null default false,
  tenant_max_risk text not null default 'commit' check (tenant_max_risk in ('read','draft','commit'))
);
create table ai_conversation (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  user_id uuid not null references app_user,
  title text not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id)
);
create table ai_message (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  conversation_id uuid not null,
  role text not null check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, conversation_id) references ai_conversation (tenant_id, id) on delete cascade
);
create table ai_action_request (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  user_id uuid not null references app_user,
  source text not null check (source in ('ai_chat','mcp')),
  action text not null,
  input jsonb not null,
  input_hash bytea not null,
  preview jsonb not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','failed','stale')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  decided_at timestamptz,
  primary key (tenant_id, id)
);
create table ai_usage (
  tenant_id uuid not null references tenant,
  day date not null,
  tokens bigint not null default 0,
  requests integer not null default 0,
  primary key (tenant_id, day)
);

do $$ declare t text; begin
  foreach t in array array['ai_policy','ai_conversation','ai_message','ai_action_request','ai_usage'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I to erp_app using (tenant_id = app.tenant_id()) with check (tenant_id = app.tenant_id())', t);
    execute format('create policy migration_owner on %I to current_user using (true) with check (true)', t);
  end loop;
end $$;
-- A conversation and a pending approval belong to one person, not to the whole business.
create policy own_rows on ai_conversation as restrictive to erp_app
  using (user_id = nullif(current_setting('app.user_id', true), '')::uuid);
create policy own_rows on ai_action_request as restrictive to erp_app
  using (user_id = nullif(current_setting('app.user_id', true), '')::uuid);

grant select, insert (tenant_id, tenant_chat, tenant_mcp, tenant_max_risk),
  update (tenant_chat, tenant_mcp, tenant_max_risk) on ai_policy to erp_app;
grant select, insert, delete on ai_conversation, ai_message to erp_app;
grant select, insert, update on ai_action_request, ai_usage to erp_app;
create policy platform_admin on ai_policy to erp_admin using (true) with check (true);
grant select, insert, update on ai_policy to erp_admin;

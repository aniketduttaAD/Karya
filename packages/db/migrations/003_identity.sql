-- Sign-in columns on the existing user table, then the auth library's own tables.
alter table app_user
  add column email_verified boolean not null default false,
  add column image text,
  add column updated_at timestamptz not null default now(),
  add column two_factor_enabled boolean not null default false;

create table auth_session (id uuid primary key default gen_random_uuid(), "expiresAt" timestamptz not null, token text not null unique,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text,
  "userId" uuid not null references app_user on delete cascade, "activeTenantId" text);
create table auth_account (id uuid primary key default gen_random_uuid(), "accountId" text not null, "providerId" text not null,
  "userId" uuid not null references app_user on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text,
  "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text, password text,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null);
create table auth_verification (id uuid primary key default gen_random_uuid(), identifier text not null, value text not null,
  "expiresAt" timestamptz not null, "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now());
create table auth_two_factor (id uuid primary key default gen_random_uuid(), secret text not null, "backupCodes" text not null,
  "userId" uuid not null references app_user on delete cascade, verified boolean, "failedVerificationCount" integer, "lockedUntil" timestamptz);
create table auth_passkey (id uuid primary key default gen_random_uuid(), name text, "publicKey" text not null,
  "userId" uuid not null references app_user on delete cascade, "credentialID" text not null, counter integer not null,
  "deviceType" text not null, "backedUp" boolean not null, transports text, "createdAt" timestamptz, aaguid text);
create index on auth_session ("userId");
create index on auth_account ("userId");
create index on auth_verification (identifier);
create index on auth_two_factor ("userId");
create index on auth_passkey ("userId");
create index on auth_passkey ("credentialID");
grant select, insert, update, delete on auth_session, auth_account, auth_verification, auth_two_factor, auth_passkey to erp_auth;

create table invitation (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  email text not null,
  role_id uuid not null,
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, role_id) references role (tenant_id, id) on delete cascade
);
alter table invitation enable row level security;
alter table invitation force row level security;
create policy tenant_isolation on invitation to erp_app using (tenant_id = app.tenant_id()) with check (tenant_id = app.tenant_id());
create policy migration_owner on invitation to current_user using (true) with check (true);
grant select, insert, update, delete on invitation to erp_app;

create table platform_user (
  user_id uuid primary key references app_user,
  role text not null check (role in ('super_admin','support','operations','content')),
  created_at timestamptz not null default now()
);
grant select, insert on platform_user to erp_admin;

create table support_visit (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  staff_user_id uuid not null references platform_user,
  reason text not null,
  mode text not null check (mode in ('view','act')),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (tenant_id, id)
);
alter table support_visit enable row level security;
alter table support_visit force row level security;
create policy tenant_reads on support_visit for select to erp_app using (tenant_id = app.tenant_id());
create policy platform_admin on support_visit to erp_admin using (true) with check (true);
create policy migration_owner on support_visit to current_user using (true) with check (true);
grant select on support_visit to erp_app;
grant select, insert on support_visit to erp_admin;

-- A new business: tenant, the founder's membership and the Owner role, or nothing. Same (slug, user) twice is a no-op.
create function app.provision_tenant(p_user uuid, p_slug text, p_name text, p_timezone text)
returns uuid language plpgsql security definer set search_path = pg_catalog, public
as $$
declare t uuid; m uuid; r uuid;
begin
  select tn.id into t from tenant tn join membership ms on ms.tenant_id = tn.id where tn.slug = p_slug and ms.user_id = p_user;
  if t is not null then return t; end if;
  insert into tenant (slug, name, timezone) values (p_slug, p_name, p_timezone) returning id into t;
  insert into membership (tenant_id, user_id, status) values (t, p_user, 'active') returning id into m;
  insert into role (tenant_id, name, is_system) values (t, 'Owner', true) returning id into r;
  insert into role_permission (tenant_id, role_id, permission) values (t, r, '*');
  insert into membership_role (tenant_id, membership_id, role_id) values (t, m, r);
  return t;
end $$;

-- Sign-in time lookups. Each answers only about the person or token given.
create function app.my_tenants(p_user uuid)
returns table (tenant_id uuid, name text, membership_id uuid)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select t.id, t.name, m.id from membership m join tenant t on t.id = m.tenant_id
  where m.user_id = p_user and m.status = 'active' and t.status = 'active' order by t.name
$$;

create function app.accept_invitation(p_token_hash bytea, p_user uuid)
returns uuid language plpgsql security definer set search_path = pg_catalog, public
as $$
declare i record; m uuid;
begin
  select inv.* into i from invitation inv join app_user u on lower(u.email) = lower(inv.email)
   where inv.token_hash = p_token_hash and u.id = p_user and u.email_verified
     and inv.accepted_at is null and inv.expires_at > now() for update of inv;
  if not found then return null; end if;
  insert into membership (tenant_id, user_id, status) values (i.tenant_id, p_user, 'active')
    on conflict (tenant_id, user_id) do update set status = 'active' returning id into m;
  insert into membership_role (tenant_id, membership_id, role_id) values (i.tenant_id, m, i.role_id) on conflict do nothing;
  update invitation set accepted_at = now() where tenant_id = i.tenant_id and id = i.id;
  return i.tenant_id;
end $$;

revoke execute on function app.provision_tenant(uuid,text,text,text), app.my_tenants(uuid), app.accept_invitation(bytea,uuid) from public;
grant execute on function app.provision_tenant(uuid,text,text,text), app.my_tenants(uuid), app.accept_invitation(bytea,uuid) to erp_auth;

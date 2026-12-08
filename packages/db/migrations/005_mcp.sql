-- OAuth tables for outside AI apps (Better Auth's provider). Person-level, not tenant data.
create table jwks (id uuid primary key default gen_random_uuid(), "publicKey" text not null, "privateKey" text not null,
  "createdAt" timestamptz not null default now(), "expiresAt" timestamptz, alg text, crv text);
create table "oauthClient" (id uuid primary key default gen_random_uuid(), "clientId" text not null unique, "clientSecret" text,
  "clientDiscoveryId" text, disabled boolean, "skipConsent" boolean, "enableEndSession" boolean, "subjectType" text,
  scopes jsonb, "clientCredentialsScopes" jsonb, "userId" uuid references app_user on delete cascade,
  "createdAt" timestamptz, "updatedAt" timestamptz, name text, uri text, icon text, contacts jsonb, tos text, policy text,
  "softwareId" text, "softwareVersion" text, "softwareStatement" text, "redirectUris" jsonb not null,
  "postLogoutRedirectUris" jsonb, "backchannelLogoutUri" text, "backchannelLogoutSessionRequired" boolean,
  "tokenEndpointAuthMethod" text, "applicationType" text, jwks text, "jwksUri" text, "grantTypes" jsonb,
  "responseTypes" jsonb, "requirePKCE" boolean, "dpopBoundAccessTokens" boolean, "referenceId" text, metadata jsonb);
create table "oauthResource" (id uuid primary key default gen_random_uuid(), identifier text not null unique, name text not null,
  "accessTokenTtl" integer, "refreshTokenTtl" integer, "signingAlgorithm" text, "signingKeyId" text, "allowedScopes" jsonb,
  "customClaims" jsonb, "dpopBoundAccessTokensRequired" boolean, disabled boolean, "createdAt" timestamptz,
  "updatedAt" timestamptz, "policyVersion" integer, metadata jsonb);
create table "oauthClientResource" (id uuid primary key default gen_random_uuid(),
  "clientId" text not null references "oauthClient" ("clientId") on delete cascade,
  "resourceId" text not null references "oauthResource" (identifier) on delete cascade, metadata jsonb, "createdAt" timestamptz);
create table "oauthRefreshToken" (id uuid primary key default gen_random_uuid(), token text not null unique,
  "clientId" text not null references "oauthClient" ("clientId") on delete cascade,
  "sessionId" uuid references auth_session on delete set null, "userId" uuid not null references app_user on delete cascade,
  "referenceId" text, "authorizationCodeId" text, resources jsonb, "requestedUserInfoClaims" jsonb,
  "expiresAt" timestamptz not null, "createdAt" timestamptz not null default now(), revoked timestamptz,
  "rotatedAt" timestamptz, "rotationReplayResponse" text, "rotationReplayExpiresAt" timestamptz, "authTime" timestamptz,
  confirmation jsonb, scopes jsonb not null);
create table "oauthAccessToken" (id uuid primary key default gen_random_uuid(), token text not null unique,
  "clientId" text not null references "oauthClient" ("clientId") on delete cascade,
  "sessionId" uuid references auth_session on delete set null, "userId" uuid references app_user on delete cascade,
  "referenceId" text, "authorizationCodeId" text, resources jsonb, "requestedUserInfoClaims" jsonb,
  "refreshId" uuid references "oauthRefreshToken" on delete cascade, "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default now(), revoked timestamptz, confirmation jsonb, scopes jsonb not null);
create table "oauthConsent" (id uuid primary key default gen_random_uuid(),
  "clientId" text not null references "oauthClient" ("clientId") on delete cascade,
  "userId" uuid references app_user on delete cascade, "referenceId" text, resources jsonb, "requestedUserInfoClaims" jsonb,
  scopes jsonb not null, "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
  "lastUsedAt" timestamptz);
create table "oauthClientAssertion" (id text primary key, "expiresAt" timestamptz not null);
grant select, insert, update, delete on jwks, "oauthClient", "oauthResource", "oauthClientResource", "oauthRefreshToken",
  "oauthAccessToken", "oauthConsent", "oauthClientAssertion" to erp_auth;

-- Chunks of help and, later, tenant documents. Filtered by tenant before any similarity ranking.
create table ai_document_embedding (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  source_type text not null,
  source_id uuid not null,
  chunk integer not null,
  content text not null,
  embedding vector(768) not null,
  primary key (tenant_id, id),
  unique (tenant_id, source_type, source_id, chunk)
);
alter table ai_document_embedding enable row level security;
alter table ai_document_embedding force row level security;
create policy tenant_isolation on ai_document_embedding to erp_app using (tenant_id = app.tenant_id()) with check (tenant_id = app.tenant_id());
create policy migration_owner on ai_document_embedding to current_user using (true) with check (true);
grant select, insert, update, delete on ai_document_embedding to erp_app;

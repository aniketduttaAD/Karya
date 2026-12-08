import type { FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import type { Pool } from 'pg';
import { Problem } from '../kernel/errors.js';
import type { Authenticate } from '../kernel/http.js';
import { unitOfWork } from '../kernel/uow.js';
import {
  applyFieldPolicies,
  loadAccess,
  MFA_ROLES,
  resolve,
  type PermissionCache,
} from '../modules/identity/public.js';
import { headersOf, type Auth } from './auth.js';

export interface Deps {
  auth: Auth;
  authPool: Pool;
  appPool: Pool;
  redis: Redis;
  cache: PermissionCache;
  url: string;
  requireMfa: boolean;
}

/** Signed-in person, with the cross-site and rate checks every request needs. */
export async function signedIn(deps: Deps, request: FastifyRequest) {
  // a cookie is sent by any site, so state changes must also come from ours
  if (request.method !== 'GET' && request.headers.origin !== new URL(deps.url).origin) {
    throw new Problem(403, 'access/bad-origin', 'This request did not come from the app');
  }
  const session = await deps.auth.api.getSession({ headers: headersOf(request) });
  if (!session) throw new Problem(401, 'access/sign-in-required', 'Please sign in');
  const key = `rate:${session.user.id}:${Math.floor(Date.now() / 60_000)}`;
  const used = await deps.redis.incr(key);
  if (used === 1) await deps.redis.expire(key, 120);
  if (used > 600) throw new Problem(429, 'access/too-many-requests', 'Too many requests, wait a minute');
  return session;
}

export const myTenants = async (pool: Pool, userId: string) =>
  (
    await pool.query<{ tenant_id: string; name: string; membership_id: string }>(
      'select * from app.my_tenants($1)',
      [userId],
    )
  ).rows;

/** Session, then membership, then tenant. This is the only source of a tenant id. */
export async function resolveContext(deps: Deps, request: FastifyRequest, catalogue: readonly string[]) {
  const session = await signedIn(deps, request);
  const tenants = await myTenants(deps.authPool, session.user.id);
  const active = (session.session as { activeTenantId?: string | null }).activeTenantId;
  const tenant =
    tenants.find((t) => t.tenant_id === active) ?? (tenants.length === 1 ? tenants[0] : undefined);
  if (!tenant) throw new Problem(403, 'access/no-business', 'Choose or create a business first');
  return { session, tenant, ...(await accessFor(deps, session.user, tenant, catalogue)) };
}

/** What one person may do in one business, for a session or a connected app alike. */
export async function accessFor(
  deps: Deps,
  user: { id: string; twoFactorEnabled?: boolean | null | undefined },
  tenant: { tenant_id: string; membership_id: string },
  catalogue: readonly string[],
) {
  const scope = { tenantId: tenant.tenant_id, userId: user.id };
  const access = await deps.cache.get(tenant.tenant_id, tenant.membership_id, () =>
    unitOfWork(deps.appPool, scope, (tx) => loadAccess(tx, tenant.membership_id)),
  );
  if (!access.active)
    throw new Problem(403, 'access/no-business', 'You no longer have access to this business');
  const mfaMissing = deps.requireMfa && !user.twoFactorEnabled && access.roles.some((r) => MFA_ROLES.has(r));
  const granted = resolve(access.grants, catalogue);
  // until two-step sign-in is on, an owner or admin can look but not change
  const permissions = mfaMissing ? new Set([...granted].filter((p) => p.endsWith('.read'))) : granted;
  const fields = new Map(access.fields);
  return {
    mfaMissing,
    context: {
      ...scope,
      actorType: 'user' as const,
      permissions,
      redact: <T>(resource: string, value: T) => applyFieldPolicies(value, resource, fields),
    },
  };
}

export const sessionAuth =
  (deps: Deps, catalogue: readonly string[]): Authenticate =>
  async (request) =>
    (await resolveContext(deps, request, catalogue)).context;

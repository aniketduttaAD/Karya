import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Redis } from 'ioredis';
import type { Pool } from 'pg';
import { z } from 'zod';
import { writeAudit } from '../kernel/audit.js';
import { Problem } from '../kernel/errors.js';
import { openApi, type PlainRoute } from '../kernel/openapi.js';
import { unitOfWork } from '../kernel/uow.js';
import { permissionCache } from '../modules/identity/public.js';
import { authRoutes, headersOf, type Auth } from './auth.js';

const Change = z.object({
  status: z.enum(['active', 'suspended']).optional(),
  modules: z.array(z.string().max(40)).max(50).optional(),
  reason: z.string().trim().min(5).max(300),
});

const AiChange = z.object({
  chat: z.boolean(),
  mcp: z.boolean(),
  maxRisk: z.enum(['read', 'draft', 'commit']),
  dailyTokens: z.number().int().min(0).max(100_000_000),
  killed: z.boolean(),
  reason: z.string().trim().min(5).max(300),
});

export const adminSpecRoutes: PlainRoute[] = [
  { method: 'GET', path: '/api/v1/staff/me', title: 'Which staff member am I' },
  { method: 'GET', path: '/api/v1/tenants', title: 'List businesses' },
  {
    method: 'POST',
    path: '/api/v1/tenants/{id}',
    title: 'Change modules or status of a business',
    input: Change,
  },
  {
    method: 'POST',
    path: '/api/v1/tenants/{id}/ai',
    title: 'Set the AI policy of a business',
    input: AiChange,
  },
];

export interface AdminDeps {
  auth: Auth;
  adminPool: Pool;
  redis: Redis;
  url: string;
}

export function adminRoutes(server: FastifyInstance, { auth, adminPool, redis, url }: AdminDeps): void {
  const staff = async (request: Parameters<typeof headersOf>[0], write = false) => {
    if (request.method !== 'GET' && request.headers.origin !== new URL(url).origin) {
      throw new Problem(403, 'access/bad-origin', 'This request did not come from the app');
    }
    const session = await auth.api.getSession({ headers: headersOf(request) });
    if (!session) throw new Problem(401, 'access/sign-in-required', 'Please sign in');
    const found = await adminPool.query<{ role: string }>(
      'select role from platform_user where user_id = $1',
      [session.user.id],
    );
    const role = found.rows[0]?.role;
    if (!role) throw new Problem(403, 'access/denied', 'Staff only');
    if (!session.user.twoFactorEnabled)
      throw new Problem(403, 'access/mfa-required', 'Turn on two-step sign-in first');
    if (write && role !== 'super_admin')
      throw new Problem(403, 'access/denied', 'Only a super admin can do this');
    return { id: session.user.id, role };
  };

  server.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const status = error instanceof Problem ? error.status : (error.statusCode ?? 500);
    if (status >= 500) request.log.error(error);
    void reply
      .status(status)
      .type('application/problem+json')
      .send({
        type: error instanceof Problem ? error.type : 'server/error',
        title: status < 500 ? error.message : 'Something went wrong',
        status,
        requestId: request.id,
      });
  });
  authRoutes(server, auth, url);

  const spec = openApi([], adminSpecRoutes);
  server.get('/api/v1/openapi.json', async (request) => {
    await staff(request);
    return spec;
  });
  server.get('/api/v1/staff/me', async (request) => staff(request));
  server.get('/api/v1/tenants', async (request) => {
    await staff(request);
    const { rows } = await adminPool.query(
      `select t.id, t.name, t.slug, t.status, t.modules, t.created_at,
        (select count(*)::int from membership m where m.tenant_id = t.id and m.status = 'active') as members,
        (select json_build_object('chat', p.chat, 'mcp', p.mcp, 'maxRisk', p.max_risk, 'dailyTokens', p.daily_tokens,
           'killed', p.killed) from ai_policy p where p.tenant_id = t.id) as ai
       from tenant t order by t.created_at desc limit 200`,
    );
    return { items: rows };
  });
  server.post<{ Params: { id: string } }>('/api/v1/tenants/:id', async (request) => {
    const actor = await staff(request, true);
    const id = z.uuid().safeParse(request.params.id);
    const change = Change.safeParse(request.body);
    if (!id.success || !change.success)
      throw new Problem(422, 'input/invalid', 'Give a status or modules, and a reason');
    await unitOfWork(adminPool, { tenantId: id.data, userId: actor.id }, async (tx) => {
      const found = await tx.query<{ status: string; modules: string[] }>(
        'select status, modules from tenant where id = $1 for update',
        [id.data],
      );
      const before = found.rows[0];
      if (!before) throw new Problem(404, 'platform/no-such-business', 'Business not found');
      const { status = before.status, modules = before.modules, reason } = change.data;
      await tx.query('update tenant set status = $2, modules = $3 where id = $1', [id.data, status, modules]);
      await writeAudit(tx, {
        tenantId: id.data,
        actorType: 'platform_admin',
        actorId: actor.id,
        action: 'platform.tenant.update',
        recordType: 'tenant',
        recordId: id.data,
        changes: {
          status: { old: before.status, new: status },
          modules: { old: before.modules, new: modules },
          reason: { old: null, new: reason },
        },
        requestId: randomUUID(),
      });
    });
    await permissionCache(redis).clear(id.data);
    return { ok: true };
  });
  server.post<{ Params: { id: string } }>('/api/v1/tenants/:id/ai', async (request) => {
    const actor = await staff(request, true);
    const id = z.uuid().safeParse(request.params.id);
    const change = AiChange.safeParse(request.body);
    if (!id.success || !change.success)
      throw new Problem(422, 'input/invalid', 'Give the AI settings and a reason');
    const { chat, mcp, maxRisk, dailyTokens, killed, reason } = change.data;
    await unitOfWork(adminPool, { tenantId: id.data, userId: actor.id }, async (tx) => {
      const found = await tx.query('select 1 from tenant where id = $1', [id.data]);
      if (!found.rowCount) throw new Problem(404, 'platform/no-such-business', 'Business not found');
      await tx.query(
        `insert into ai_policy (tenant_id, chat, mcp, max_risk, daily_tokens, killed) values ($1,$2,$3,$4,$5,$6)
         on conflict (tenant_id) do update set chat = excluded.chat, mcp = excluded.mcp,
           max_risk = excluded.max_risk, daily_tokens = excluded.daily_tokens, killed = excluded.killed`,
        [id.data, chat, mcp, maxRisk, dailyTokens, killed],
      );
      await writeAudit(tx, {
        tenantId: id.data,
        actorType: 'platform_admin',
        actorId: actor.id,
        action: 'platform.ai-policy.update',
        recordType: 'ai_policy',
        recordId: id.data,
        changes: {
          policy: { old: null, new: { chat, mcp, maxRisk, dailyTokens, killed } },
          reason: { old: null, new: reason },
        },
        requestId: randomUUID(),
      });
    });
    return { ok: true };
  });
}

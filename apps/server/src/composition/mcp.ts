import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { requireMcpAuth } from '@better-auth/mcp';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Action, Context } from '../kernel/actions.js';
import { writeAudit } from '../kernel/audit.js';
import { Problem } from '../kernel/errors.js';
import { unitOfWork } from '../kernel/uow.js';
import { allowed, callTool, loadPolicy, searchHelp, toolName } from '../modules/ai/public.js';
import { headersOf } from './auth.js';
import { accessFor, myTenants, type Deps } from './session.js';

const refuse = (status: number, message: string) =>
  Response.json({ error: 'access_denied', error_description: message }, { status });

const text = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] });

export interface Grant {
  userId: string;
  clientId: string;
  tenantId: string;
  scopes: Set<string>;
}

/** Everything checked again on every request: approval, membership, policy, rate, role. */
export async function connectedServer(
  deps: Deps,
  actions: Action[],
  catalogue: readonly string[],
  { userId, clientId, tenantId, scopes }: Grant,
): Promise<McpServer | Response> {
  // removing the app in Settings stops it at once, before its token expires
  const consent = await deps.authPool.query(
    `update "oauthConsent" set "lastUsedAt" = now() where "userId" = $1 and "clientId" = $2 and "referenceId" = $3
     returning 1`,
    [userId, clientId, tenantId],
  );
  if (!consent.rowCount) return refuse(401, 'This app is no longer connected');
  const tenant = (await myTenants(deps.authPool, userId)).find((t) => t.tenant_id === tenantId);
  if (!tenant) return refuse(403, 'You no longer have access to this business');
  const policy = await unitOfWork(deps.appPool, { tenantId, userId }, (tx) => loadPolicy(tx, tenantId));
  if (!policy.mcp) return refuse(403, 'Outside AI apps are turned off for this business');
  const key = `rate:mcp:${userId}:${Math.floor(Date.now() / 60_000)}`;
  const used = await deps.redis.incr(key);
  if (used === 1) await deps.redis.expire(key, 120);
  if (used > 120) return refuse(429, 'Too many requests, wait a minute');

  const person = await deps.authPool.query<{ two_factor_enabled: boolean }>(
    'select two_factor_enabled from app_user where id = $1',
    [userId],
  );
  const user = { id: userId, twoFactorEnabled: person.rows[0]?.two_factor_enabled };
  const access = await accessFor(deps, user, tenant, catalogue);
  const ctx: Context = { ...access.context, actorType: 'mcp', requestId: randomUUID(), catalogue };

  const mcp = new McpServer({ name: 'erp', version: '1.0.0' });
  for (const action of actions.filter((a) => allowed(a, policy, ctx.permissions, scopes))) {
    mcp.registerTool(
      toolName(action.name),
      {
        title: action.title,
        description: `${action.description} Business: ${tenant.name}.`,
        inputSchema: action.input as z.ZodObject,
        annotations: { readOnlyHint: action.risk === 'read' },
      },
      async (input: unknown) => {
        const out = await callTool(deps.appPool, action, input, { ...ctx, requestId: randomUUID() });
        if ('status' in out)
          return text({
            status: 'waiting_for_approval',
            approveAt: `${deps.url}/ai`,
            preview: out.preview,
          });
        return text(out);
      },
    );
  }
  mcp.registerTool(
    'search_help',
    { description: 'How to do something in this product.', inputSchema: z.object({ query: z.string() }) },
    async ({ query }) => text({ articles: searchHelp(query) }),
  );
  return mcp;
}

/** The one MCP endpoint. */
export function mcpRoutes(
  server: FastifyInstance,
  deps: Deps,
  actions: Action[],
  catalogue: readonly string[],
): void {
  const guarded = requireMcpAuth(
    // the library's declared type is narrower than its own auth instance under exactOptionalPropertyTypes
    deps.auth as unknown as Parameters<typeof requireMcpAuth>[0],
    async (request, claims) => {
      const built = await connectedServer(deps, actions, catalogue, {
        userId: claims.sub!,
        clientId: String(claims.azp ?? claims.client_id ?? ''),
        tenantId: String(claims.tenant ?? ''),
        scopes: new Set(String(claims.scope ?? '').split(' ')),
      });
      if (built instanceof Response) return built;
      return createMcpHandler(() => built).fetch(request);
    },
    { resource: `${deps.url}/mcp`, challengeScopes: ['erp:read', 'erp:write', 'offline_access'] },
  );

  server.route({
    method: ['GET', 'POST', 'DELETE'],
    url: '/mcp',
    handler: async (request, reply) => {
      const response = await guarded(
        new Request(new URL('/mcp', deps.url), {
          method: request.method,
          headers: headersOf(request),
          ...(request.body ? { body: JSON.stringify(request.body) } : {}),
        }),
      );
      reply.status(response.status);
      for (const [name, value] of response.headers) reply.header(name, value);
      return reply.send(response.body ? Readable.fromWeb(response.body as never) : null);
    },
  });
}

/** The signed-in person's connected apps for the current business. */
export function appRoutes(
  server: FastifyInstance,
  deps: Deps,
  person: (request: FastifyRequest) => Promise<{ context: Context }>,
): void {
  server.get('/api/chat/apps', async (request) => {
    const { context } = await person(request);
    const { rows } = await deps.authPool.query(
      `select c."clientId" as id, coalesce(c.name, c."clientId") as name, o.scopes, o."lastUsedAt"
       from "oauthConsent" o join "oauthClient" c on c."clientId" = o."clientId"
       where o."userId" = $1 and o."referenceId" = $2 order by 2`,
      [context.userId, context.tenantId],
    );
    return { items: rows };
  });
  server.post('/api/chat/apps/revoke', async (request) => {
    const { context } = await person(request);
    const body = z.object({ id: z.string().max(500) }).safeParse(request.body);
    if (!body.success) throw new Problem(422, 'input/invalid', 'Some details are not right');
    for (const table of ['oauthAccessToken', 'oauthRefreshToken', 'oauthConsent']) {
      await deps.authPool.query(
        `delete from "${table}" where "userId" = $1 and "referenceId" = $2 and "clientId" = $3`,
        [context.userId, context.tenantId, body.data.id],
      );
    }
    await unitOfWork(deps.appPool, context, (tx) =>
      writeAudit(tx, {
        tenantId: context.tenantId,
        actorType: 'user',
        actorId: context.userId,
        action: 'ai.app.revoke',
        recordType: 'connected_app',
        changes: { app: { old: body.data.id, new: null } },
        requestId: context.requestId,
      }),
    );
    return { ok: true };
  });
}

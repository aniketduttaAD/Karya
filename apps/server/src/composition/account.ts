import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sha256, writeAudit } from '../kernel/audit.js';
import { nextRun } from '../kernel/dispatch.js';
import { Problem } from '../kernel/errors.js';
import type { PlainRoute } from '../kernel/openapi.js';
import { unitOfWork } from '../kernel/uow.js';
import { ROLE_TEMPLATES } from '../modules/identity/public.js';
import { myTenants, resolveContext, signedIn, type Deps } from './session.js';

const NewBusiness = z.object({
  name: z.string().trim().min(2).max(80),
  timezone: z
    .string()
    .refine(
      (tz) => Intl.supportedValuesOf('timeZone').includes(tz) || tz === 'Asia/Kolkata',
      'Unknown time zone',
    )
    .default('Asia/Kolkata'),
});
const Switch = z.object({ tenantId: z.uuid() });
const Accept = z.object({ token: z.string().min(20).max(100) });

export const accountRoutes: PlainRoute[] = [
  { method: 'GET', path: '/api/v1/me', title: 'Who am I and what may I do' },
  { method: 'POST', path: '/api/v1/tenants', title: 'Create a business', input: NewBusiness },
  { method: 'POST', path: '/api/v1/me/tenant', title: 'Switch business', input: Switch },
  { method: 'POST', path: '/api/v1/invitations/accept', title: 'Accept an invitation', input: Accept },
];

function parse<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw new Problem(422, 'input/invalid', 'Some details are not right', undefined, fields);
  }
  return parsed.data;
}

const setActive = (deps: Deps, sessionId: string, tenantId: string) =>
  deps.authPool.query('update auth_session set "activeTenantId" = $2 where id = $1', [sessionId, tenantId]);

/** Safe to run again: every insert is skipped when it already happened. */
async function provision(deps: Deps, userId: string, input: z.output<typeof NewBusiness>): Promise<string> {
  const base =
    input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'business';
  const slug = `${base}-${sha256(userId, input.name).toString('hex').slice(0, 8)}`;
  const created = await deps.authPool.query<{ id: string }>(
    'select app.provision_tenant($1,$2,$3,$4) as id',
    [userId, slug, input.name, input.timezone],
  );
  const tenantId = created.rows[0]!.id;
  await unitOfWork(deps.appPool, { tenantId, userId }, async (tx) => {
    for (const [name, permissions] of Object.entries(ROLE_TEMPLATES)) {
      const role = await tx.query<{ id: string }>(
        'insert into role (tenant_id, name) values ($1,$2) on conflict (tenant_id, name) do nothing returning id',
        [tenantId, name],
      );
      if (role.rows[0]) {
        await tx.query(
          'insert into role_permission (tenant_id, role_id, permission) select $1,$2,unnest($3::text[])',
          [tenantId, role.rows[0].id, permissions],
        );
      }
    }
    const task = await tx.query(
      `insert into scheduled_task (tenant_id, job_type, cron, next_run_at) values ($1,'platform.audit-verify','0 2 * * *',$2)
       on conflict do nothing`,
      [tenantId, nextRun('0 2 * * *', input.timezone)],
    );
    if (task.rowCount) {
      await writeAudit(tx, {
        tenantId,
        actorType: 'user',
        actorId: userId,
        action: 'identity.tenant.create',
        recordType: 'tenant',
        recordId: tenantId,
        changes: { name: { old: null, new: input.name } },
        requestId: randomUUID(),
      });
    }
  });
  return tenantId;
}

export function accountHandlers(server: FastifyInstance, deps: Deps, catalogue: readonly string[]): void {
  server.get('/api/v1/me', async (request) => {
    const session = await signedIn(deps, request);
    const tenants = await myTenants(deps.authPool, session.user.id);
    const current = tenants.length
      ? await resolveContext(deps, request, catalogue).catch(() => undefined)
      : undefined;
    return {
      user: {
        name: session.user.name,
        email: session.user.email,
        twoFactor: !!session.user.twoFactorEnabled,
      },
      businesses: tenants.map((t) => ({ id: t.tenant_id, name: t.name })),
      business: current ? { id: current.tenant.tenant_id, name: current.tenant.name } : null,
      permissions: current ? [...current.context.permissions] : [],
      mfaRequired: current?.mfaMissing ?? false,
    };
  });

  server.post('/api/v1/tenants', async (request) => {
    const session = await signedIn(deps, request);
    if (!session.user.emailVerified)
      throw new Problem(403, 'access/verify-email', 'Confirm your email first');
    const input = parse(NewBusiness, request.body);
    if ((await myTenants(deps.authPool, session.user.id)).length >= 5) {
      throw new Problem(409, 'identity/too-many', 'You already belong to 5 businesses');
    }
    const tenantId = await provision(deps, session.user.id, input);
    await setActive(deps, session.session.id, tenantId);
    return { id: tenantId };
  });

  server.post('/api/v1/me/tenant', async (request) => {
    const session = await signedIn(deps, request);
    const { tenantId } = parse(Switch, request.body);
    if (!(await myTenants(deps.authPool, session.user.id)).some((t) => t.tenant_id === tenantId)) {
      throw new Problem(404, 'identity/no-such-business', 'Business not found');
    }
    await setActive(deps, session.session.id, tenantId);
    return { ok: true };
  });

  server.post('/api/v1/invitations/accept', async (request) => {
    const session = await signedIn(deps, request);
    const { token } = parse(Accept, request.body);
    const accepted = await deps.authPool.query<{ id: string | null }>(
      'select app.accept_invitation($1,$2) as id',
      [sha256(token), session.user.id],
    );
    const tenantId = accepted.rows[0]?.id;
    if (!tenantId) {
      throw new Problem(
        404,
        'identity/invitation-invalid',
        'This invitation is not valid for your email, or has expired',
      );
    }
    await deps.cache.clear(tenantId);
    await unitOfWork(deps.appPool, { tenantId, userId: session.user.id }, (tx) =>
      writeAudit(tx, {
        tenantId,
        actorType: 'user',
        actorId: session.user.id,
        action: 'identity.invitation.accept',
        recordType: 'user',
        recordId: session.user.id,
        changes: { member: { old: null, new: session.user.email } },
        requestId: randomUUID(),
      }),
    );
    await setActive(deps, session.session.id, tenantId);
    return { id: tenantId };
  });
}

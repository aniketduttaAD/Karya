import type { Pool } from 'pg';
import { runAction, type Action, type Context } from '../../../kernel/actions.js';
import { canonical, sha256 } from '../../../kernel/audit.js';
import { Problem } from '../../../kernel/errors.js';
import { unitOfWork } from '../../../kernel/uow.js';
import { allowed } from '../domain/policy.js';
import { loadPolicy } from './store.js';

/** What the person is shown, worked out by us and never by the model. */
const previewOf = async (pool: Pool, action: Action, input: unknown, ctx: Context) => ({
  title: action.title,
  effect: action.description,
  details: action.preview
    ? await unitOfWork(pool, ctx, (tx) => action.preview!(input as never, tx))
    : (input as Record<string, unknown>),
});

export async function requestApproval(pool: Pool, action: Action, raw: unknown, ctx: Context) {
  const input = action.input.parse(raw);
  const preview = await previewOf(pool, action, input, ctx);
  const { rows } = await unitOfWork(pool, ctx, (tx) =>
    tx.query<{ id: string }>(
      `insert into ai_action_request (tenant_id, user_id, source, action, input, input_hash, preview, expires_at)
       values ($1,$2,$3,$4,$5,$6,$7, now() + interval '30 minutes') returning id`,
      [
        ctx.tenantId,
        ctx.userId,
        ctx.actorType,
        action.name,
        JSON.stringify(input),
        sha256(canonical(input)),
        JSON.stringify(preview),
      ],
    ),
  );
  return { id: rows[0]!.id, preview };
}

export const pendingApprovals = (pool: Pool, ctx: Context) =>
  unitOfWork(pool, ctx, async (tx) => {
    const { rows } = await tx.query(
      `select id, source, preview, created_at from ai_action_request
       where tenant_id = $1 and status = 'pending' and expires_at > now() order by created_at`,
      [ctx.tenantId],
    );
    return rows;
  });

/**
 * Only a signed-in person reaches this. `ctx` is that person's own context, so permission is checked
 * again now; policy, input and preview are re-checked before the action runs.
 */
export async function decide(
  pool: Pool,
  actions: Action[],
  ctx: Context,
  id: string,
  approve: boolean,
): Promise<{ status: 'approved' | 'rejected' }> {
  // claiming first means two clicks cannot run it twice
  const claimed = await unitOfWork(pool, ctx, (tx) =>
    tx.query(
      `update ai_action_request set status = $3, decided_at = now()
       where tenant_id = $1 and id = $2 and status = 'pending' and expires_at > now()
       returning source, action, input, input_hash, preview`,
      [ctx.tenantId, id, approve ? 'approved' : 'rejected'],
    ),
  );
  const request = claimed.rows[0];
  if (!request) throw new Problem(404, 'ai/no-such-request', 'This request is no longer waiting');
  if (!approve) return { status: 'rejected' };
  const mark = (status: string) =>
    unitOfWork(pool, ctx, (tx) =>
      tx.query('update ai_action_request set status = $3 where tenant_id = $1 and id = $2', [
        ctx.tenantId,
        id,
        status,
      ]),
    );
  try {
    const action = actions.find((a) => a.name === request.action);
    const policy = await unitOfWork(pool, ctx, (tx) => loadPolicy(tx, ctx.tenantId));
    const open = request.source === 'mcp' ? policy.mcp : policy.chat;
    if (!action || !open || !allowed(action, policy, ctx.permissions))
      throw new Problem(403, 'access/denied', 'This is not allowed any more');
    const input = action.input.parse(request.input);
    const same =
      sha256(canonical(input)).equals(request.input_hash) &&
      canonical(await previewOf(pool, action, input, ctx)) === canonical(request.preview);
    if (!same) {
      await mark('stale');
      throw new Problem(409, 'ai/changed', 'Something changed since this was prepared, ask again');
    }
    await runAction(pool, action, input, { ...ctx, actorType: request.source }, `ai:${id}`);
    return { status: 'approved' };
  } catch (error) {
    if ((error as Problem).type !== 'ai/changed') await mark('failed');
    throw error;
  }
}

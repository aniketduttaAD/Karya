import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { canonical, sha256, writeAudit } from './audit.js';
import { Problem } from './errors.js';
import { unitOfWork } from './uow.js';

export type Risk = 'read' | 'draft' | 'commit' | 'restricted';

export interface Context {
  tenantId: string;
  userId?: string | undefined;
  actorType: 'user' | 'ai_chat' | 'mcp' | 'api_key' | 'automation' | 'platform_admin' | 'system';
  permissions: ReadonlySet<string>;
  requestId: string;
  /** Every permission that exists, filled in by the HTTP layer from the registry. */
  catalogue?: readonly string[] | undefined;
  /** Applies field policies to an output. */
  redact?: <T>(resource: string, value: T) => T;
}

export interface HandlerContext extends Context {
  tx: PoolClient;
  /** Names the record this change touched, for the audit entry. */
  record(recordType: string, recordId?: string, changes?: unknown): void;
  emit(topic: string, payload: unknown): void;
  /** Runs once the change is committed, for example to clear a cache. */
  afterCommit(work: () => Promise<unknown>): void;
  catalogue: readonly string[];
}

export interface Action<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> {
  name: string;
  title: string;
  description: string;
  input: I;
  output: O;
  permission: string;
  risk: Risk;
  idempotent: boolean;
  ai: { expose: boolean; group: string };
  http: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; path: string };
  /** What a person is shown before approving an AI request: names, not ids. */
  preview?(input: z.output<I>, tx: PoolClient): Promise<Record<string, unknown>>;
  handler(input: z.output<I>, ctx: HandlerContext): Promise<z.input<O>>;
}

export function defineAction<I extends z.ZodType, O extends z.ZodType>(action: Action<I, O>): Action<I, O> {
  if (!action.permission || !action.description)
    throw new Error(`${action.name}: permission and description are required`);
  return action;
}

export class Registry {
  private readonly actions = new Map<string, Action>();

  add(...actions: Action<never, z.ZodType>[] | Action[]): this {
    for (const action of actions as Action[]) {
      if (this.actions.has(action.name)) throw new Error(`Duplicate action ${action.name}`);
      this.actions.set(action.name, action);
    }
    return this;
  }
  all(): Action[] {
    return [...this.actions.values()];
  }
}

// ponytail: rate limit and data scope steps need identity, so they arrive with phase 01.
export async function runAction<I extends z.ZodType, O extends z.ZodType>(
  pool: Pool,
  action: Action<I, O>,
  rawInput: unknown,
  ctx: Context,
  idempotencyKey?: string,
): Promise<z.output<O>> {
  if (!ctx.permissions.has(action.permission)) {
    throw new Problem(403, 'access/denied', 'You do not have permission to do this');
  }
  const parsed = action.input.safeParse(rawInput ?? {});
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw new Problem(422, 'input/invalid', 'Some details are not right', undefined, fields);
  }
  if (action.idempotent && !idempotencyKey) {
    throw new Problem(400, 'request/idempotency-key-required', 'Send an Idempotency-Key header');
  }

  const later: (() => Promise<unknown>)[] = [];
  const result = await unitOfWork(pool, ctx, async (tx) => {
    later.length = 0;
    const key = action.idempotent ? idempotencyKey : undefined;
    if (key) {
      const hash = sha256(canonical(parsed.data));
      const claimed = await tx.query(
        `insert into idempotency_key (tenant_id, key, action, request_hash) values ($1,$2,$3,$4)
         on conflict do nothing`,
        [ctx.tenantId, key, action.name, hash],
      );
      if (claimed.rowCount === 0) {
        const { rows } = await tx.query<{ action: string; request_hash: Buffer; response: unknown }>(
          'select action, request_hash, response from idempotency_key where tenant_id = $1 and key = $2',
          [ctx.tenantId, key],
        );
        const stored = rows[0];
        if (!stored || stored.action !== action.name || !stored.request_hash.equals(hash)) {
          throw new Problem(
            409,
            'request/idempotency-conflict',
            'This key was already used for a different request',
          );
        }
        return action.output.parse(stored.response);
      }
    }

    let recorded: { recordType: string; recordId?: string | undefined; changes?: unknown } | undefined;
    const events: { topic: string; payload: unknown }[] = [];
    const output = action.output.parse(
      await action.handler(parsed.data, {
        ...ctx,
        tx,
        record: (recordType, recordId, changes) => (recorded = { recordType, recordId, changes }),
        emit: (topic, payload) => events.push({ topic, payload }),
        afterCommit: (work) => later.push(work),
        catalogue: ctx.catalogue ?? [],
      }),
    );

    if (action.risk !== 'read') {
      if (!recorded) throw new Error(`${action.name} changed data without calling ctx.record()`);
      await writeAudit(tx, {
        ...recorded,
        tenantId: ctx.tenantId,
        actorType: ctx.actorType,
        actorId: ctx.userId,
        action: action.name,
        requestId: ctx.requestId,
      });
    }
    for (const event of events) {
      await tx.query('insert into outbox (tenant_id, topic, payload) values ($1,$2,$3)', [
        ctx.tenantId,
        event.topic,
        JSON.stringify(event.payload),
      ]);
    }
    if (key) {
      await tx.query('update idempotency_key set response = $3 where tenant_id = $1 and key = $2', [
        ctx.tenantId,
        key,
        JSON.stringify(output),
      ]);
    }
    return output;
  });
  for (const work of later) await work();
  return result;
}

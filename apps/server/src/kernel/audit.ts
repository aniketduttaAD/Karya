import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';

export interface AuditEntry {
  tenantId: string;
  actorType: string;
  actorId?: string | undefined;
  action: string;
  recordType: string;
  recordId?: string | undefined;
  changes?: unknown;
  requestId: string;
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export const sha256 = (...parts: (string | Buffer)[]) =>
  parts.reduce((h, p) => h.update(p), createHash('sha256')).digest();

/** Appends to the tenant's hash chain. The lock keeps two writers from using the same previous hash. */
export async function writeAudit(tx: PoolClient, entry: AuditEntry): Promise<void> {
  await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`audit:${entry.tenantId}`]);
  const previous = await tx.query<{ hash: Buffer }>(
    'select hash from audit_event where tenant_id = $1 order by at desc, id desc limit 1',
    [entry.tenantId],
  );
  const prev = previous.rows[0]?.hash ?? null;
  const at = new Date();
  const hash = sha256(prev ?? '', canonical({ ...entry, at: at.toISOString() }));
  await tx.query(
    `insert into audit_event (tenant_id, at, actor_type, actor_id, action, record_type, record_id, changes, request_id, prev_hash, hash)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      entry.tenantId,
      at,
      entry.actorType,
      entry.actorId ?? null,
      entry.action,
      entry.recordType,
      entry.recordId ?? null,
      entry.changes === undefined ? null : JSON.stringify(entry.changes),
      entry.requestId,
      prev,
      hash,
    ],
  );
}

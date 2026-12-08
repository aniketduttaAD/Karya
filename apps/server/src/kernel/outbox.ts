import type { Pool } from 'pg';
import { unitOfWork } from './uow.js';

export type Publish = (message: {
  id: string;
  tenantId: string;
  topic: string;
  payload: unknown;
}) => Promise<unknown>;

/** At least once: publish happens before commit, and the queue drops a repeated id. */
export async function relayOutbox(pool: Pool, publish: Publish, limit = 100): Promise<number> {
  const { rows } = await pool.query<{ tenant_id: string; id: string }>(
    'select * from app.pending_outbox($1)',
    [limit],
  );
  let sent = 0;
  for (const { tenant_id: tenantId, id } of rows) {
    await unitOfWork(pool, { tenantId }, async (tx) => {
      const found = await tx.query<{ topic: string; payload: unknown }>(
        'select topic, payload from outbox where tenant_id = $1 and id = $2 and published_at is null for update skip locked',
        [tenantId, id],
      );
      const row = found.rows[0];
      if (!row) return;
      await publish({ id, tenantId, ...row });
      await tx.query('update outbox set published_at = now() where tenant_id = $1 and id = $2', [
        tenantId,
        id,
      ]);
      sent++;
    });
  }
  return sent;
}

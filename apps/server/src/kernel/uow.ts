import type { Pool, PoolClient } from 'pg';

export interface Scope {
  tenantId: string;
  userId?: string | undefined;
}

const RETRYABLE = new Set(['40001', '40P01']);

/** The only way to query tenant data: one transaction with the tenant set, so row security applies. */
export async function unitOfWork<T>(
  pool: Pool,
  scope: Scope,
  work: (tx: PoolClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const tx = await pool.connect();
    let broken = false;
    try {
      await tx.query('begin');
      await tx.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [
        scope.tenantId,
        scope.userId ?? '',
      ]);
      const result = await work(tx);
      await tx.query('commit');
      return result;
    } catch (error) {
      await tx.query('rollback').catch(() => (broken = true));
      if (attempt >= 3 || !RETRYABLE.has((error as { code?: string }).code ?? '')) throw error;
    } finally {
      tx.release(broken);
    }
  }
}

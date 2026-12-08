import type { Pool } from 'pg';
import { unitOfWork } from './uow.js';

export interface JobData {
  tenantId: string;
  topic: string;
  payload: unknown;
}

/** One job_run row per (job type, period): a redelivered job that already finished does nothing. */
export async function runJob(pool: Pool, queue: string, id: string, job: JobData, work: () => Promise<void>) {
  const scope = { tenantId: job.tenantId };
  const key = [job.tenantId, job.topic, id];
  const claimed = await unitOfWork(pool, scope, (tx) =>
    tx.query(
      `insert into job_run (tenant_id, job_type, period_key, queue, status, attempts, started_at)
       values ($1,$2,$3,$4,'running',1,now())
       on conflict (tenant_id, job_type, period_key) do update
         set status = 'running', attempts = job_run.attempts + 1, started_at = now()
         where job_run.status <> 'done'`,
      [...key, queue],
    ),
  );
  if (!claimed.rowCount) return;
  const finish = (status: 'done' | 'failed', error: string | null) =>
    unitOfWork(pool, scope, (tx) =>
      tx.query(
        'update job_run set status = $4, error = $5, finished_at = now() where tenant_id = $1 and job_type = $2 and period_key = $3',
        [...key, status, error],
      ),
    );
  try {
    await work();
  } catch (error) {
    await finish('failed', String(error));
    throw error;
  }
  await finish('done', null);
}

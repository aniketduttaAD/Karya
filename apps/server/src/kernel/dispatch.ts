import { CronExpressionParser } from 'cron-parser';
import type { Pool } from 'pg';
import { unitOfWork } from './uow.js';

export const nextRun = (cron: string, timezone: string, after = new Date()) =>
  CronExpressionParser.parse(cron, { currentDate: after, tz: timezone }).next().toDate();

/** Claims due rows. The period key makes a run impossible to create twice; downtime yields one catch-up run. */
export async function dispatchDue(pool: Pool, limit = 100): Promise<number> {
  const due = await pool.query<{ tenant_id: string; job_type: string }>('select * from app.due_tasks($1)', [
    limit,
  ]);
  let sent = 0;
  for (const { tenant_id: tenantId, job_type: jobType } of due.rows) {
    await unitOfWork(pool, { tenantId }, async (tx) => {
      const found = await tx.query<{ cron: string; next_run_at: Date; timezone: string }>(
        `select s.cron, s.next_run_at, t.timezone from scheduled_task s join tenant t on t.id = s.tenant_id
         where s.job_type = $1 and s.enabled and s.next_run_at <= now() and t.status = 'active' for update of s skip locked`,
        [jobType],
      );
      const task = found.rows[0];
      if (!task) return;
      await tx.query('insert into outbox (tenant_id, topic, payload) values ($1,$2,$3)', [
        tenantId,
        `job:${jobType}`,
        JSON.stringify({ period: task.next_run_at.toISOString() }),
      ]);
      await tx.query('update scheduled_task set next_run_at = $2 where job_type = $1', [
        jobType,
        nextRun(task.cron, task.timezone),
      ]);
      sent++;
    });
  }
  return sent;
}

import type { Pool } from 'pg';
import { verifyAudit } from '../kernel/audit.js';
import { appUrl } from '../kernel/config.js';
import { runJob, type JobData } from '../kernel/jobs.js';
import type { Mail } from '../kernel/mail.js';
import { unitOfWork } from '../kernel/uow.js';

/** One place that says what each queued message does. */
export async function handleJob(
  pool: Pool,
  send: (mail: Mail) => Promise<unknown>,
  queue: string,
  job: { id: string; name: string; data: unknown },
): Promise<void> {
  if (job.name === 'auth.email') return void (await send(job.data as Mail));
  const data = job.data as JobData;
  await runJob(pool, queue, job.id, data, async () => {
    if (data.topic === 'identity.member.invited') {
      const { email, token } = data.payload as { email: string; token: string };
      await send({
        to: email,
        subject: 'You are invited',
        // the token stays in the fragment, so it never reaches a server log
        text: `Sign up or sign in with this email address, then open:\n\n${appUrl()}/invite#${token}\n\nThe link works for 7 days.`,
      });
    }
    if (data.topic === 'job:platform.audit-verify') {
      const broken = await unitOfWork(pool, data, (tx) => verifyAudit(tx, data.tenantId));
      if (broken) throw new Error(`Audit chain broken at ${broken}`);
    }
  });
}

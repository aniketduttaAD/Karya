import { Worker } from 'bullmq';
import { Pool } from 'pg';
import { db, valkey } from './kernel/config.js';
import { runJob, type JobData } from './kernel/jobs.js';

const queues = process.argv
  .find((a) => a.startsWith('--queues='))
  ?.slice(9)
  .split(',') ?? ['default'];
const pool = new Pool(db('erp_app', 'DB_APP_PASSWORD'));

const workers = queues.map(
  (name) =>
    new Worker<JobData>(
      name,
      // No consumers exist yet, so the job only records that it ran.
      (job) => runJob(pool, name, job.id!, job.data, async () => {}),
      { connection: valkey() },
    ),
);
for (const w of workers) w.on('error', (error) => console.error(error));

process.once('SIGTERM', async () => {
  await Promise.all(workers.map((w) => w.close()));
  await pool.end();
});

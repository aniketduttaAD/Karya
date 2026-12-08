import { Worker } from 'bullmq';
import { Pool } from 'pg';
import { handleJob } from './composition/jobs.js';
import { db, valkey } from './kernel/config.js';
import { mailer } from './kernel/mail.js';

const queues = process.argv
  .find((a) => a.startsWith('--queues='))
  ?.slice(9)
  .split(',') ?? ['default'];
const pool = new Pool(db('erp_app', 'DB_APP_PASSWORD'));
const send = mailer();

const workers = queues.map(
  (name) =>
    new Worker(name, (job) => handleJob(pool, send, name, { id: job.id!, name: job.name, data: job.data }), {
      connection: valkey(),
    }),
);
for (const w of workers) w.on('error', (error) => console.error(error));

process.once('SIGTERM', async () => {
  await Promise.all(workers.map((w) => w.close()));
  await pool.end();
});

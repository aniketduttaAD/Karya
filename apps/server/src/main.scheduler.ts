import { setTimeout as sleep } from 'node:timers/promises';
import { Queue } from 'bullmq';
import { Pool } from 'pg';
import { db, valkey } from './kernel/config.js';
import { dispatchDue } from './kernel/dispatch.js';
import { relayOutbox } from './kernel/outbox.js';

const pool = new Pool(db('erp_app', 'DB_APP_PASSWORD'));
const queue = new Queue('default', { connection: valkey() });
let running = true;
process.once('SIGTERM', () => (running = false));

// Row locks with skip locked make a second scheduler harmless.
while (running) {
  let sent = 0;
  try {
    await dispatchDue(pool);
    sent = await relayOutbox(pool, (m) =>
      queue.add(m.topic, m, {
        jobId: m.id,
        attempts: 5,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 1000,
      }),
    );
  } catch (error) {
    console.error(error);
  }
  if (!sent) await sleep(1000);
}
await queue.close();
await pool.end();

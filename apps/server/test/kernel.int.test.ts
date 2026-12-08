import { randomUUID } from 'node:crypto';
import { Queue, Worker } from 'bullmq';
import { Client, Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runAction, type Context } from '../src/kernel/actions.js';
import { readiness } from '../src/kernel/health.js';
import { runJob, type JobData } from '../src/kernel/jobs.js';
import { migrate } from '../src/kernel/migrate.js';
import { relayOutbox } from '../src/kernel/outbox.js';
import { unitOfWork } from '../src/kernel/uow.js';
import { listActivity } from '../src/modules/platform/public.js';
import { createPing } from './fixtures/ping.js';

// Needs a PostgreSQL made by deploy/postgres and a Valkey. See README "Run the tests".
const env = process.env;
const base = {
  host: 'localhost',
  port: Number(env.TEST_DB_PORT),
  database: 'erp',
  password: env.TEST_DB_PASSWORD,
};
const valkey = { host: 'localhost', port: Number(env.TEST_VALKEY_PORT), password: env.TEST_DB_PASSWORD! };

describe.skipIf(!env.TEST_DB_PORT)('kernel against real services', () => {
  let owner: Client;
  let pool: Pool;
  const tenant = async (): Promise<Context> => {
    const id = randomUUID();
    await owner.query('insert into tenant (id, slug, name) values ($1,$2,$2)', [id, id]);
    return {
      tenantId: id,
      actorType: 'system',
      requestId: randomUUID(),
      permissions: new Set([createPing.permission, listActivity.permission]),
    };
  };

  beforeAll(async () => {
    owner = new Client({ ...base, user: 'erp_owner' });
    await owner.connect();
    await migrate(owner, new URL('../../../packages/db/migrations/', import.meta.url));
    pool = new Pool({ ...base, user: 'erp_app' });
  });
  afterAll(async () => {
    await pool?.end();
    await owner?.end();
  });

  it('is ready only when the database and Valkey both answer', async () => {
    const up = readiness(pool, valkey);
    const down = readiness(pool, { ...valkey, port: 1 });
    await expect(up()).resolves.toBeDefined();
    await expect(down()).rejects.toThrow();
    up.close();
    down.close();
  });

  it('writes audit and outbox, chains hashes, and hides both from another tenant', async () => {
    const [a, b] = [await tenant(), await tenant()];
    await runAction(pool, createPing, { message: 'one' }, a, randomUUID());
    await runAction(pool, createPing, { message: 'two' }, a, randomUUID());
    expect((await runAction(pool, listActivity, {}, a)).items).toHaveLength(2);
    expect((await runAction(pool, listActivity, {}, b)).items).toHaveLength(0);
    const { rows } = await owner.query(
      'select hash, prev_hash from audit_event where tenant_id = $1 order by at, id',
      [a.tenantId],
    );
    expect(rows[0].prev_hash).toBeNull();
    expect(rows[1].prev_hash).toEqual(rows[0].hash);
  });

  it('refuses without permission and writes nothing', async () => {
    const ctx = { ...(await tenant()), permissions: new Set<string>() };
    await expect(runAction(pool, createPing, { message: 'x' }, ctx, randomUUID())).rejects.toMatchObject({
      status: 403,
    });
    const { rows } = await owner.query('select 1 from audit_event where tenant_id = $1', [ctx.tenantId]);
    expect(rows).toHaveLength(0);
  });

  it('replays the same idempotency key and rejects a changed body', async () => {
    const ctx = await tenant();
    const key = randomUUID();
    const [first, second] = await Promise.all([
      runAction(pool, createPing, { message: 'x' }, ctx, key),
      runAction(pool, createPing, { message: 'x' }, ctx, key),
    ]);
    expect(second).toEqual(first);
    await expect(runAction(pool, createPing, { message: 'y' }, ctx, key)).rejects.toMatchObject({
      status: 409,
    });
    expect((await runAction(pool, listActivity, {}, ctx)).items).toHaveLength(1);
  });

  it('relays the outbox through Valkey to a worker that records job_run', async () => {
    const ctx = await tenant();
    await runAction(pool, createPing, { message: 'x' }, ctx, randomUUID());
    const name = `test-${randomUUID()}`;
    const queue = new Queue(name, { connection: valkey });
    const worker = new Worker<JobData>(name, (job) => runJob(pool, name, job.id!, job.data, async () => {}), {
      connection: valkey,
    });
    const finished = new Promise<void>((resolve) =>
      worker.on('completed', (job) => void (job.data.tenantId === ctx.tenantId && resolve())),
    );
    while (await relayOutbox(pool, (m) => queue.add(m.topic, m, { jobId: m.id })));
    await finished;
    const status = await unitOfWork(pool, ctx, (tx) => tx.query('select status from job_run'));
    expect(status.rows).toEqual([{ status: 'done' }]);
    await worker.close();
    await queue.obliterate({ force: true });
    await queue.close();
  });
});

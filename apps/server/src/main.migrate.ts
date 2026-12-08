import { Client } from 'pg';
import { db } from './kernel/config.js';
import { migrate } from './kernel/migrate.js';

const client = new Client(db('erp_owner', 'DB_OWNER_PASSWORD'));
await client.connect();
console.log('applied:', await migrate(client, new URL('../migrations/', import.meta.url)));
const demo = process.env.DEMO_TENANT_ID;
if (demo) {
  await client.query(
    "insert into tenant (id, slug, name) values ($1, 'demo', 'Demo business') on conflict do nothing",
    [demo],
  );
}
await client.end();

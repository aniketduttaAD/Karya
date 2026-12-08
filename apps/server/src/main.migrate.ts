import { Client } from 'pg';
import { db } from './kernel/config.js';
import { migrate } from './kernel/migrate.js';

const client = new Client(db('erp_owner', 'DB_OWNER_PASSWORD'));
await client.connect();
console.log('applied:', await migrate(client, new URL('../migrations/', import.meta.url)));
await client.end();

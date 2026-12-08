import { Pool } from 'pg';
import { demoAuth } from './composition/auth.js';
import { registry } from './composition/registry.js';
import { db, port } from './kernel/config.js';
import { routes, serve } from './kernel/http.js';

const pool = new Pool(db('erp_app', 'DB_APP_PASSWORD'));
const actions = registry();
const auth = demoAuth(
  process.env.DEMO_TENANT_ID,
  actions.all().map((a) => a.permission),
);

await serve({
  port: port(3000),
  ready: () => pool.query('select 1'),
  setup: (server) => routes(server, pool, actions, auth),
});

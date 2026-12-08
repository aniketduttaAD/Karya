import { Pool } from 'pg';
import { apiRoutes } from './composition/api.js';
import { signInServices } from './composition/services.js';
import { db, port, valkey } from './kernel/config.js';
import { readiness } from './kernel/health.js';
import { serve } from './kernel/http.js';
import { permissionCache } from './modules/identity/public.js';

const appPool = new Pool(db('erp_app', 'DB_APP_PASSWORD'));
const services = signInServices();
const requireMfa = process.env.REQUIRE_MFA !== 'off';

await serve({
  port: port(3000),
  ready: readiness(appPool, valkey()),
  setup: (server) =>
    apiRoutes(server, { ...services, appPool, cache: permissionCache(services.redis), requireMfa }),
});

import { createAnthropic } from '@ai-sdk/anthropic';
import { Pool } from 'pg';
import { aiRoutes } from './composition/ai.js';
import { signInServices } from './composition/services.js';
import { db, port, secret, valkey } from './kernel/config.js';
import { readiness } from './kernel/health.js';
import { serve } from './kernel/http.js';
import { permissionCache } from './modules/identity/public.js';

const appPool = new Pool(db('erp_app', 'DB_APP_PASSWORD'));
const services = signInServices();
const requireMfa = process.env.REQUIRE_MFA !== 'off';
const keySet = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY_FILE;
const model = keySet
  ? createAnthropic({ apiKey: secret('ANTHROPIC_API_KEY') })(process.env.AI_MODEL || 'claude-sonnet-5-5')
  : undefined;

await serve({
  port: port(3001),
  ready: readiness(appPool, valkey()),
  setup: (server) =>
    aiRoutes(server, { ...services, appPool, cache: permissionCache(services.redis), requireMfa }, model),
});

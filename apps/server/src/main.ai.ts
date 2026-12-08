import { Pool } from 'pg';
import { db, port, valkey } from './kernel/config.js';
import { readiness } from './kernel/health.js';
import { serve } from './kernel/http.js';

// Chat and MCP arrive in phase 02.
const pool = new Pool(db('erp_app', 'DB_APP_PASSWORD'));
await serve({ port: port(3001), ready: readiness(pool, valkey()) });

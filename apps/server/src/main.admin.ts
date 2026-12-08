import { Pool } from 'pg';
import { db, port } from './kernel/config.js';
import { serve } from './kernel/http.js';

// Admin API arrives in phase 01.
const pool = new Pool(db('erp_admin', 'DB_ADMIN_PASSWORD'));
await serve({ port: port(3002), ready: () => pool.query('select 1') });

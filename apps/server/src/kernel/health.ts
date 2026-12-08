import { Redis } from 'ioredis';
import type { Pool } from 'pg';

/** Ready means both the database and Valkey answer. Fails fast so the health check does not hang. */
export function readiness(pool: Pool, valkey: { host: string; port: number; password: string }) {
  const redis = new Redis({ ...valkey, maxRetriesPerRequest: 1, commandTimeout: 2000 });
  redis.on('error', () => {}); // reported by the failing ping
  const check = () => Promise.all([pool.query('select 1'), redis.ping()]);
  return Object.assign(check, { close: () => redis.disconnect() });
}

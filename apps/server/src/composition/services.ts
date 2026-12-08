import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import { appUrl, db, secret, valkey } from '../kernel/config.js';
import type { Mail } from '../kernel/mail.js';
import { createAuth } from './auth.js';

/** What the api and admin processes share to sign people in. */
export function signInServices(url = appUrl(), oauth = true) {
  const authPool = new Pool(db('erp_auth', 'DB_AUTH_PASSWORD'));
  const redis = new Redis(valkey());
  const urgent = new Queue('urgent', { connection: valkey() });
  const send = (mail: Mail) =>
    urgent.add('auth.email', mail, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: true,
      removeOnFail: { age: 3600 },
    });
  const auth = createAuth({
    pool: authPool,
    redis,
    url,
    secret: secret('APP_KEY'),
    send,
    oauth,
    breachCheck: process.env.BREACH_CHECK !== 'off',
  });
  return { auth, authPool, redis, url };
}

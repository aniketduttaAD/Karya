import { readFileSync } from 'node:fs';

const env = process.env;

/** NAME_FILE (a compose secret) wins over NAME. */
export function secret(name: string): string {
  const file = env[`${name}_FILE`];
  const value = file ? readFileSync(file, 'utf8').trim() : env[name];
  if (!value) throw new Error(`Missing secret ${name}`);
  return value;
}

export const db = (user: string, passwordName: string) => ({
  host: env.DB_HOST ?? 'localhost',
  port: Number(env.DB_PORT ?? 5432),
  database: env.DB_NAME ?? 'erp',
  user,
  password: secret(passwordName),
});

export const valkey = () => ({
  host: env.VALKEY_HOST ?? 'localhost',
  port: Number(env.VALKEY_PORT ?? 6379),
  password: secret('VALKEY_PASSWORD'),
});

export const port = (fallback: number) => Number(env.PORT ?? fallback);

export const appUrl = () => process.env.APP_URL ?? 'http://localhost:5173';

export const mail = () => ({
  host: env.SMTP_HOST || undefined,
  port: Number(env.SMTP_PORT || 587),
  user: env.SMTP_USER || undefined,
  password: env.SMTP_PASSWORD_FILE ? readFileSync(env.SMTP_PASSWORD_FILE, 'utf8').trim() : env.SMTP_PASSWORD,
  from: env.MAIL_FROM || 'ERP <no-reply@localhost>',
});

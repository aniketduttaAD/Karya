import { readdir, readFile } from 'node:fs/promises';
import type { Client } from 'pg';

/** Applies *.sql in name order, once each, one transaction per file. */
export async function migrate(client: Client, dir: URL): Promise<string[]> {
  await client.query("select pg_advisory_lock(hashtextextended('erp:migrate', 0))");
  await client.query(
    'create table if not exists schema_migration (name text primary key, applied_at timestamptz not null default now())',
  );
  const done = new Set(
    (await client.query<{ name: string }>('select name from schema_migration')).rows.map((r) => r.name),
  );
  const applied: string[] = [];
  for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    await client.query('begin');
    try {
      await client.query(await readFile(new URL(name, dir), 'utf8'));
      await client.query('insert into schema_migration (name) values ($1)', [name]);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    }
    applied.push(name);
  }
  return applied;
}

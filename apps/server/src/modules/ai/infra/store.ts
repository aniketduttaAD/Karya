import type { PoolClient } from 'pg';
import { DEFAULT_ROW, effective, type PolicyRow } from '../domain/policy.js';

export const policyRow = async (tx: PoolClient, tenantId: string): Promise<PolicyRow> =>
  (await tx.query<PolicyRow>('select * from ai_policy where tenant_id = $1', [tenantId])).rows[0] ??
  DEFAULT_ROW;

export const loadPolicy = async (tx: PoolClient, tenantId: string) =>
  effective(await policyRow(tx, tenantId));

export const tokensToday = async (tx: PoolClient, tenantId: string): Promise<number> =>
  Number(
    (await tx.query('select tokens from ai_usage where tenant_id = $1 and day = current_date', [tenantId]))
      .rows[0]?.tokens ?? 0,
  );

export const addUsage = (tx: PoolClient, tenantId: string, tokens: number) =>
  tx.query(
    `insert into ai_usage (tenant_id, day, tokens, requests) values ($1, current_date, $2, 1)
     on conflict (tenant_id, day) do update set tokens = ai_usage.tokens + excluded.tokens, requests = ai_usage.requests + 1`,
    [tenantId, tokens],
  );

export const aiStore = { policyRow, tokensToday };

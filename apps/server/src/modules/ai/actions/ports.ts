import type { PoolClient } from 'pg';
import type { PolicyRow } from '../domain/policy.js';

export interface AiStore {
  policyRow(tx: PoolClient, tenantId: string): Promise<PolicyRow>;
  tokensToday(tx: PoolClient, tenantId: string): Promise<number>;
}

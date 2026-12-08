import type { Authenticate } from '../kernel/http.js';
import { Problem } from '../kernel/errors.js';

/**
 * Phase 00 has no sign-in. With DEMO_TENANT_ID set, every caller acts in that one tenant;
 * without it every request is refused. Never set it on a server that holds real data.
 */
export const demoAuth =
  (tenantId: string | undefined, permissions: string[]): Authenticate =>
  () => {
    if (!tenantId) throw new Problem(401, 'access/sign-in-required', 'Please sign in');
    return { tenantId, actorType: 'system', permissions: new Set(permissions) };
  };

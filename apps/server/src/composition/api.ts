import type { FastifyInstance } from 'fastify';
import { routes } from '../kernel/http.js';
import { accountHandlers, accountRoutes } from './account.js';
import { authRoutes } from './auth.js';
import { registry } from './registry.js';
import { sessionAuth, type Deps } from './session.js';

export function apiRoutes(server: FastifyInstance, deps: Deps): void {
  const actions = registry(deps.redis);
  const catalogue = [...new Set(actions.all().map((a) => a.permission))];
  authRoutes(server, deps.auth, deps.url);
  accountHandlers(server, deps, catalogue);
  routes(server, deps.appPool, actions, sessionAuth(deps, catalogue), accountRoutes);
}

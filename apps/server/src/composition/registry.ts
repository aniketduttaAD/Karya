import type { Redis } from 'ioredis';
import { Registry } from '../kernel/actions.js';
import { aiActions, aiStore } from '../modules/ai/public.js';
import { catalogueActions } from '../modules/catalogue/public.js';
import { identityActions, permissionCache } from '../modules/identity/public.js';
import { listActivity } from '../modules/platform/public.js';

export const registry = (redis: Redis) =>
  new Registry()
    .add(listActivity)
    .add(...catalogueActions)
    .add(...aiActions(aiStore))
    .add(...identityActions(permissionCache(redis)));

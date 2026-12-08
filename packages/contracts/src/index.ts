import { z } from 'zod';

export const ActivityListInput = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) });
export const ActivityList = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      at: z.string(),
      actorType: z.string(),
      action: z.string(),
      recordType: z.string(),
      actor: z.string().nullable(),
      changes: z.unknown(),
    }),
  ),
});
export type ActivityItem = z.infer<typeof ActivityList>['items'][number];
export * from './identity.js';
export * from './ai.js';
export * from './catalogue.js';

import { z } from 'zod';

export const PingCreateInput = z.object({ message: z.string().trim().min(1).max(200) });
export const PingView = z.object({ id: z.uuid(), message: z.string() });

export const ActivityListInput = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) });
export const ActivityList = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      at: z.string(),
      actorType: z.string(),
      action: z.string(),
      recordType: z.string(),
    }),
  ),
});
export type ActivityItem = z.infer<typeof ActivityList>['items'][number];

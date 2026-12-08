import { z } from 'zod';

const Level = z.enum(['read', 'draft', 'commit']);
export const AiSettingsInput = z.object({ chat: z.boolean(), mcp: z.boolean(), maxRisk: Level });
export const AiSettings = AiSettingsInput.extend({
  platform: z.object({ chat: z.boolean(), mcp: z.boolean(), maxRisk: Level }),
  usage: z.object({ tokens: z.number(), limit: z.number() }),
});
export type AiSettingsView = z.infer<typeof AiSettings>;

export const ChatInput = z.object({
  message: z.string().trim().min(1).max(4000),
  conversationId: z.uuid().optional(),
  page: z.string().max(100).optional(),
});
export const Decision = z.object({ approve: z.boolean() });

/** One line of the chat stream. */
export type ChatEvent =
  | { type: 'start'; conversationId: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string }
  | { type: 'approval'; id: string; preview: Preview }
  | { type: 'records'; title: string; rows: Record<string, unknown>[] }
  | { type: 'error'; message: string }
  | { type: 'done' };
export interface Preview {
  title: string;
  effect: string;
  details: Record<string, unknown>;
}

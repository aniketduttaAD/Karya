// The smallest possible write action, used to test the kernel itself.
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { defineAction } from '../../src/kernel/actions.js';

const PingCreateInput = z.object({ message: z.string().trim().min(1).max(200) });
const PingView = z.object({ id: z.uuid(), message: z.string() });

export const createPing = defineAction({
  name: 'platform.ping.create',
  title: 'Send a test message',
  description: 'Demo change that proves audit and outbox work. Stores nothing else.',
  input: PingCreateInput,
  output: PingView,
  permission: 'platform.ping.create',
  risk: 'draft',
  idempotent: true,
  ai: { expose: false, group: 'platform' },
  http: { method: 'POST', path: '/api/v1/platform/pings' },
  handler: async (input, ctx) => {
    const ping = { id: randomUUID(), message: input.message };
    ctx.record('ping', ping.id, { message: ping.message });
    ctx.emit('platform.ping.created', ping);
    return ping;
  },
});

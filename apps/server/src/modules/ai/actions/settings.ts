import { AiSettings, AiSettingsInput, Nothing, Ok } from '@erp/contracts';
import { defineAction } from '../../../kernel/actions.js';
import { effective } from '../domain/policy.js';
import type { AiStore } from './ports.js';

const ai = { expose: false, group: 'ai' };

export const aiActions = ({ policyRow, tokensToday }: AiStore) => [
  defineAction({
    name: 'ai.settings.get',
    title: 'See AI settings',
    description: 'Whether the assistant and outside AI apps are on, and how much was used today.',
    input: Nothing,
    output: AiSettings,
    permission: 'ai.settings.manage',
    risk: 'read',
    idempotent: false,
    ai,
    http: { method: 'GET', path: '/api/v1/ai/settings' },
    handler: async (_, ctx) => {
      const row = await policyRow(ctx.tx, ctx.tenantId);
      const now = effective(row);
      return {
        chat: row.tenant_chat,
        mcp: row.tenant_mcp,
        maxRisk: row.tenant_max_risk,
        platform: { chat: row.chat && !row.killed, mcp: row.mcp && !row.killed, maxRisk: row.max_risk },
        usage: { tokens: await tokensToday(ctx.tx, ctx.tenantId), limit: now.dailyTokens },
      };
    },
  }),
  defineAction({
    name: 'ai.settings.save',
    title: 'Change AI settings',
    description: 'Turns the assistant and outside AI apps on or off for this business.',
    input: AiSettingsInput,
    output: Ok,
    permission: 'ai.settings.manage',
    risk: 'restricted',
    idempotent: false,
    ai,
    http: { method: 'POST', path: '/api/v1/ai/settings' },
    handler: async ({ chat, mcp, maxRisk }, ctx) => {
      const before = await policyRow(ctx.tx, ctx.tenantId);
      await ctx.tx.query(
        `insert into ai_policy (tenant_id, tenant_chat, tenant_mcp, tenant_max_risk) values ($1,$2,$3,$4)
         on conflict (tenant_id) do update set tenant_chat = excluded.tenant_chat,
           tenant_mcp = excluded.tenant_mcp, tenant_max_risk = excluded.tenant_max_risk`,
        [ctx.tenantId, chat, mcp, maxRisk],
      );
      ctx.record('ai_policy', ctx.tenantId, {
        chat: { old: before.tenant_chat, new: chat },
        mcp: { old: before.tenant_mcp, new: mcp },
        maxRisk: { old: before.tenant_max_risk, new: maxRisk },
      });
      return { ok: true as const };
    },
  }),
];

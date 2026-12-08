export type AiRisk = 'read' | 'draft' | 'commit';

/** The parts of an action the gate looks at. */
export interface Gated {
  ai: { expose: boolean; group: string };
  risk: AiRisk | 'restricted';
  permission: string;
}
const RANK: Record<AiRisk, number> = { read: 0, draft: 1, commit: 2 };

export interface AiPolicy {
  chat: boolean;
  mcp: boolean;
  groups: string[];
  maxRisk: AiRisk;
  dailyTokens: number;
}

export interface PolicyRow {
  chat: boolean;
  mcp: boolean;
  groups: string[];
  max_risk: AiRisk;
  daily_tokens: number;
  killed: boolean;
  tenant_chat: boolean;
  tenant_mcp: boolean;
  tenant_max_risk: AiRisk;
}

export const DEFAULT_ROW: PolicyRow = {
  chat: true,
  mcp: true,
  groups: ['identity', 'platform', 'catalogue'],
  max_risk: 'commit',
  daily_tokens: 200_000,
  killed: false,
  tenant_chat: false,
  tenant_mcp: false,
  tenant_max_risk: 'commit',
};

/** The business can only narrow what the platform allows. */
export const effective = (row: PolicyRow): AiPolicy => ({
  chat: !row.killed && row.chat && row.tenant_chat,
  mcp: !row.killed && row.mcp && row.tenant_mcp,
  groups: row.groups,
  maxRisk: RANK[row.tenant_max_risk] < RANK[row.max_risk] ? row.tenant_max_risk : row.max_risk,
  dailyTokens: row.daily_tokens,
});

/** Role ∩ policy ∩ token scopes ∩ risk. Scopes are the risk levels a connected app was given. */
export const allowed = (
  action: Gated,
  policy: AiPolicy,
  permissions: ReadonlySet<string>,
  scopes?: ReadonlySet<string>,
): boolean =>
  action.ai.expose &&
  action.risk !== 'restricted' &&
  RANK[action.risk] <= RANK[policy.maxRisk] &&
  policy.groups.includes(action.ai.group) &&
  permissions.has(action.permission) &&
  (!scopes || scopes.has(`erp:${action.risk === 'read' ? 'read' : 'write'}`));

export const toolName = (action: string) => action.replace(/[.]/g, '_');

/** Tool groups offered at once on a page; the rest are found with find_tools. */
export const firstGroups = (page = ''): string[] => {
  const section = page.split('/')[1] ?? '';
  if (section === 'people' || section === 'roles') return ['identity'];
  // the start page shows activity, and is where most questions about records are asked
  return section ? ['catalogue'] : ['platform', 'catalogue'];
};

import { describe, expect, it } from 'vitest';
import { registry } from '../src/composition/registry.js';
import { searchHelp } from '../src/modules/ai/domain/help.js';
import { allowed, DEFAULT_ROW, effective, firstGroups } from '../src/modules/ai/domain/policy.js';

const actions = registry({} as never).all();
const invite = actions.find((a) => a.name === 'identity.member.invite')!;
const everything = new Set(actions.map((a) => a.permission));
const on = { ...DEFAULT_ROW, tenant_chat: true };

describe('AI policy gate', () => {
  it('is off until the business opts in, and the kill switch beats everything', () => {
    expect(effective(DEFAULT_ROW).chat).toBe(false);
    expect(effective(on).chat).toBe(true);
    expect(effective({ ...on, killed: true }).chat).toBe(false);
  });
  it('lets the business only narrow', () => {
    expect(effective({ ...on, max_risk: 'read', tenant_max_risk: 'commit' }).maxRisk).toBe('read');
    expect(effective({ ...on, tenant_max_risk: 'read' }).maxRisk).toBe('read');
  });
  it('needs role, risk level and scope together', () => {
    expect(allowed(invite, effective(on), everything)).toBe(true);
    expect(allowed(invite, effective(on), new Set(['identity.member.read']))).toBe(false);
    expect(allowed(invite, effective({ ...on, tenant_max_risk: 'draft' }), everything)).toBe(false);
    expect(allowed(invite, effective(on), everything, new Set(['erp:read']))).toBe(false);
  });
  it('never offers restricted actions', () => {
    const offered = actions.filter((a) =>
      allowed(a, effective({ ...on, groups: ['identity', 'platform', 'ai'] }), everything),
    );
    expect(offered.map((a) => a.name).sort()).toEqual([
      'identity.member.invite',
      'identity.member.list',
      'identity.role.list',
      'platform.activity.list',
    ]);
  });
  it('finds help by words', () => {
    expect(searchHelp('how do I invite someone')[0]?.title).toBe('Invite a person');
  });
});

it('offers the tools of the page first', () => {
  for (const page of ['/parties', '/items', '/prices', '/tax', '/company'])
    expect(firstGroups(page)).toEqual(['catalogue']);
  expect(firstGroups('/roles')).toEqual(['identity']);
  expect(firstGroups('/')).toContain('catalogue');
});

import { PERMISSIONS } from '@erp/contracts';
import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import { registry } from '../src/composition/registry.js';
import { nextRun } from '../src/kernel/dispatch.js';
import { loggedUrl } from '../src/kernel/http.js';
import { applyFieldPolicies, missing, resolve } from '../src/modules/identity/domain/access.js';

const all = ['a.read', 'a.write'];

describe('access rules', () => {
  it('lets a deny win over any allow', () => {
    const got = resolve(
      [
        { permission: '*', effect: 'allow' },
        { permission: 'a.write', effect: 'deny' },
      ],
      all,
    );
    expect([...got]).toEqual(['a.read']);
  });
  it('lets only an Owner hand out *', () => {
    expect(
      missing(
        ['*'],
        resolve(
          all.map((permission) => ({ permission, effect: 'allow' })),
          all,
        ),
      ),
    ).toEqual(['*']);
    expect(missing(['*', 'a.read'], resolve([{ permission: '*', effect: 'allow' }], all))).toEqual([]);
  });
  it('hides and masks fields at any depth', () => {
    const policies = new Map([
      ['member.email', 'hidden' as const],
      ['member.name', 'masked' as const],
    ]);
    expect(applyFieldPolicies({ items: [{ email: 'x', name: 'y', id: 1 }] }, 'member', policies)).toEqual({
      items: [{ name: '••••', id: 1 }],
    });
  });
  it('schedules in the business time zone', () => {
    const next = nextRun('0 2 * * *', 'Asia/Kolkata', new Date('2026-12-08T00:00:00Z'));
    expect(next.toISOString()).toBe('2026-12-08T20:30:00.000Z');
  });
});

describe('permission catalogue', () => {
  it('names every permission and says whether the assistant may use it', () => {
    const actions = registry({} as Redis).all();
    // true when at least one action behind the permission is offered to the assistant
    const expected = Object.fromEntries(
      actions.map((a) => [a.permission, actions.some((b) => b.permission === a.permission && b.ai.expose)]),
    );
    const listed = Object.fromEntries(Object.entries(PERMISSIONS).map(([p, v]) => [p, v.ai]));
    expect(listed).toEqual(expected);
  });
});

describe('request log', () => {
  it('keeps one-time secrets out', () => {
    expect(loggedUrl('/api/auth/verify-email?token=abc&callbackURL=%2F')).toBe('/api/auth/verify-email');
    expect(loggedUrl('/api/auth/reset-password/abc123?callbackURL=%2Freset')).toBe(
      '/api/auth/reset-password/[redacted]',
    );
  });
});

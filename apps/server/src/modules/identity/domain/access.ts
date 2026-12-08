export interface Grant {
  permission: string;
  effect: 'allow' | 'deny';
}

/**
 * A role grants the permission and none denies it. '*' is the Owner's "everything"; it stays in the
 * result (only when nothing is denied) so that only an Owner can hand out Owner.
 */
export function resolve(grants: Grant[], catalogue: readonly string[]): Set<string> {
  const matches = (g: Grant, p: string) => g.permission === '*' || g.permission === p;
  const held = new Set(
    catalogue.filter(
      (p) =>
        grants.some((g) => g.effect === 'allow' && matches(g, p)) &&
        !grants.some((g) => g.effect === 'deny' && matches(g, p)),
    ),
  );
  if (grants.some((g) => g.permission === '*') && grants.every((g) => g.effect === 'allow')) held.add('*');
  return held;
}

/** Nobody can hand out what they do not have. */
export function missing(wanted: readonly string[], held: ReadonlySet<string>): string[] {
  return wanted.filter((p) => !held.has(p));
}

export type FieldMode = 'hidden' | 'masked' | 'readonly';

/** Removes or masks `resource.field` everywhere in an output, so hidden values never leave the server. */
export function applyFieldPolicies<T>(
  value: T,
  resource: string,
  policies: ReadonlyMap<string, FieldMode>,
): T {
  if (Array.isArray(value)) return value.map((v) => applyFieldPolicies(v, resource, policies)) as T;
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    const mode = policies.get(`${resource}.${key}`);
    if (mode === 'hidden') continue;
    out[key] = mode === 'masked' ? '••••' : applyFieldPolicies(v, resource, policies);
  }
  return out as T;
}

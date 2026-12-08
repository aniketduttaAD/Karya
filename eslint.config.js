import tseslint from 'typescript-eslint';
import boundaries from 'eslint-plugin-boundaries';

const el = (type, own) => ({ element: { type, ...(own && { captured: { module: '{{ from.element.captured.module }}' } }) } });
const allow = (from, ...to) => ({ from: el(from), allow: { to } });

function layerPolicies() {
  return [
    allow('kernel', el('kernel')),
    allow('composition', el('composition'), el('kernel'), el('public')),
    allow('public', el('actions', true), el('domain', true), el('infra', true)),
    allow('domain', el('domain', true)),
    allow('actions', el('actions', true), el('domain', true), el('kernel'), el('public')),
    allow('infra', el('infra', true), el('domain', true), el('kernel')),
    allow('interfaces', el('interfaces', true), el('actions', true)),
    allow('jobs', el('jobs', true), el('actions', true), el('kernel')),
  ];
}

export default tseslint.config(
  { ignores: ['**/dist-stories/**', '**/dist/**', '**/node_modules/**', '**/.turbo/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['apps/server/src/**/*.ts'],
    plugins: { boundaries },
    settings: {
      'import/resolver': { typescript: { project: 'apps/server/tsconfig.json' } },
      'boundaries/elements': [
        { type: 'kernel', pattern: 'apps/server/src/kernel' },
        { type: 'composition', pattern: 'apps/server/src/composition' },
        { type: 'public', pattern: 'apps/server/src/modules/*/public.ts', mode: 'file', capture: ['module'] },
        ...['domain', 'actions', 'infra', 'interfaces', 'jobs'].map((type) => ({
          type,
          pattern: `apps/server/src/modules/*/${type}`,
          capture: ['module'],
        })),
      ],
    },
    // the table in docs/03: anything not listed here is refused
    rules: { 'boundaries/dependencies': ['error', { default: 'disallow', policies: layerPolicies() }] },
  },
  {
    // domain is pure: no framework, database or network
    files: ['apps/server/src/modules/*/domain/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['@nestjs/*', 'fastify', 'pg', 'drizzle-orm*', 'bullmq', 'ioredis', 'node:*'] }] },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}', 'apps/admin/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['@erp/server*', '**/server/**', '@erp/db*'] }] },
  },
);

import tseslint from 'typescript-eslint';
import boundaries from 'eslint-plugin-boundaries';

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
        { type: 'module', pattern: 'apps/server/src/modules/*' },
      ],
    },
    // kernel holds no business rules, so it may never import a module
    rules: { 'boundaries/dependencies': ['error', { default: 'allow', policies: [{ from: { element: { type: 'kernel' } }, disallow: { to: { element: { type: 'module' } } } }] }] },
  },
);

# Working rules for this repository

Read `docs/03-repository-structure.md` and `docs/04-engineering-standards.md` before changing code.

## Never

- Never write business logic in a controller, React component, job processor or AI tool. It belongs in a module's `domain` or `actions`.
- Never query the database outside a `UnitOfWork`. It sets the tenant; without it row security returns nothing.
- Never use JavaScript `number` for money, rate or quantity. Use the `Money`, `Rate`, `Qty` types.
- Never update or delete ledger or audit rows. Correct by reversal.
- Never import another module's internals. Use its `public` entry point or listen to its events.
- Never add a tenant table without `tenant_id`, composite keys, forced row security and a tenant isolation test.
- Never let a language model calculate an amount, tax, stock value or balance.

## Always

- Every state change is an action in the registry, with schema, permission, risk level, audit and tests.
- Every screen has loading, empty, error and no-permission states.
- Every posting rule has an example test and a property test.
- Run `pnpm check` (types, lint, boundaries, tests) before saying a task is done.
- Do not run Podman, Docker or other containers on the developer's machine. Database tests run in CI; manual testing happens on Railway.

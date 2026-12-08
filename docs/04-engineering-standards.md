# 04. Design patterns and engineering standards

## Patterns and where they apply

| Pattern | Used for | Not for |
| --- | --- | --- |
| Command (action) | Every state change and query exposed to users or AI | Internal helpers |
| Pipeline (decorators around actions) | Permission, idempotency, transaction, audit, rate limit | Business rules |
| Unit of Work | One transaction with tenant context | Long-running jobs (they use many short ones) |
| Repository | Loading and saving aggregates | Reports (use query objects with SQL) |
| CQRS light | Writes through aggregates, lists and reports through SQL projections | Separate databases |
| Strategy | Valuation method, pricing benefit, tax charge type, payment gateway, email provider, model provider | Two-branch `if`s |
| State machine | Document lifecycles, approvals, jobs | Simple flags |
| Domain events with transactional outbox | Side effects after commit | Anything that must be atomic |
| Ports and adapters | Everything outside the process | Splitting code that never changes |
| Plug-in points | Country packs | Tenant-written code |
| Specification | Offer conditions, automation rules, data scopes | Raw SQL from users |
| Anti-corruption layer | ERPNext import, government APIs, gateways | Internal modules |

## The action definition

```ts
export const confirmSalesInvoice = defineAction({
  name: 'sales.invoice.confirm',
  title: 'Confirm sales invoice',
  description: 'Posts a draft invoice. Creates accounting and stock entries. Cannot be edited afterwards.',
  input: z.object({ id: z.uuid(), version: z.int() }),
  output: SalesInvoiceView,
  permission: 'sales.invoice.confirm',
  risk: 'commit',
  idempotent: true,
  ai: { expose: true, group: 'sales' },
  preview: async (input, ctx) => ctx.invoices.previewPosting(input.id),
  handler: async (input, ctx) => {
    const invoice = await ctx.invoices.lock(input.id, input.version);
    const posting = invoice.confirm(await ctx.postingContext(invoice));
    await ctx.stock.apply(posting.stockMoves);
    await ctx.accounting.post(posting.ledgerLines);
    await ctx.invoices.save(invoice);
    ctx.events.add(salesInvoicePosted(invoice));
    return toView(invoice);
  },
});
```

The registry reads this once and produces the REST route, the OpenAPI entry, the chat tool, the MCP tool and the permission catalogue entry. Add a CI test that fails when an action lacks a permission, description or test.

## Money and numbers

- `numeric` in the database, string in JSON, `Money`/`Rate`/`Qty` objects in code (built on a decimal library).
- Currency precision comes from the currency. Rounding mode is a company setting, default half-even for internal, half-up where law says so.
- Split amounts so parts always sum to the whole (largest remainder), for discounts and tax distribution.
- The browser may preview totals using the same `packages/money` and tax engine, but the server recalculates and is the only authority.

## Time

- Store instants as `timestamptz` (UTC). Store business dates as `date` in the company's time zone.
- Never derive a posting date from the server clock without the tenant's time zone.
- Pass a `Clock` into domain code so tests can set the date.

## Errors

One shape everywhere (RFC 9457 problem details):

```json
{ "type": "stock/insufficient", "title": "Not enough stock", "status": 409,
  "detail": "Only 4 Nos of Item A in Main Store. You asked for 6.",
  "fields": [{ "path": "lines.0.qty", "message": "Only 4 available" }],
  "fix": [{ "label": "Receive stock", "action": "stock.receipt.create-draft" }],
  "requestId": "..." }
```

`title`, `detail` and `fix` are written for a business owner. The same object drives form errors, toasts and AI explanations. Domain errors are typed values; unknown errors become a generic message and a Sentry event.

## Concurrency

- Every editable record has `version`; stale writes return 409 with who changed it.
- Stock balances and number series are locked with `SELECT ... FOR UPDATE` in a fixed order.
- Retried requests carry an idempotency key; the same key with a different body is rejected.
- Retry serialization and deadlock errors up to 3 times inside the unit of work.

## Performance rules

- No query inside a loop; batch by ids.
- Every list is cursor paginated and has an index starting with `tenant_id`.
- Statement timeout: 5 s for web, 60 s for workers, reports on a separate pool.
- Web: route-level code splitting, initial JavaScript under 250 KB compressed, virtualised tables.

## Code standards

- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. No `any`.
- ESLint with type information and boundaries; Prettier; Knip for dead code.
- Functions do one thing; files over about 300 lines get split.
- Comments explain why, not what.
- Record significant decisions in `docs/adr/NNNN-title.md`.

## Definition of done (every feature)

1. Actions registered with permission, schema, risk and description.
2. Tenant isolation test and permission denial test.
3. Domain tests; property tests for anything with money or stock.
4. Audit entries verified.
5. Screen with loading, empty, error and no-permission states; keyboard usable; accessibility check passes.
6. Page tour, FAQ and empty-state text written.
7. AI: tool description reviewed, at least three evaluation prompts added.
8. Migration is backward compatible; seed and sample data updated.
9. Metrics and logs present; no personal data in logs.

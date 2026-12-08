# 15. Testing and quality

## Layers

| Layer | Tool | What | Speed |
| --- | --- | --- | --- |
| Domain unit | Vitest | Pricing, tax, posting, valuation, state machines | Seconds |
| Property | fast-check | Invariants over random sequences | Seconds to minutes |
| Integration | Vitest with real PostgreSQL and Valkey | Actions, row security, locks, outbox | Minutes |
| Contract | Generated from the registry | Every action: schema, permission, isolation | Minutes |
| End to end | Playwright | Main journeys per role, accessibility checks | Minutes |
| AI evaluation | Own harness | Tool choice, facts, refusals, injection | On change and nightly |
| Parity | Golden files | Same input in ERPNext and here | On engine change |
| Load | k6 | Targets from `01` on seeded data | Before release |
| Security | SAST, dependency, image and secret scan, ZAP | Known weaknesses | Each build, nightly |

## Properties that must always hold

- Debits equal credits after any sequence of post and cancel.
- Stock quantity equals the sum of ledger rows; value is never nonzero at zero quantity (allowing the documented rounding account).
- Cancel returns balances to their previous values.
- Allocations never exceed payment or outstanding.
- Document totals equal the sum of their lines and taxes.
- No sequence of calls by tenant B reads or changes tenant A.

## Concurrency tests

Run 50 parallel confirmations on the same stock and number series: no negative stock, no duplicate or missing numbers, no deadlock failures reaching the user.

## Parity with ERPNext

Run a local ERPNext only as a reference machine. Write scenarios (data, expected ledger rows) from its behaviour, keep them as your own JSON cases. Where you deliberately differ, record why in `docs/adr/`.

## Gates

| Gate | Blocks merge or release on |
| --- | --- |
| Pull request | Types, lint, boundaries, unit, property, integration, contract, migration test |
| Main | End to end, accessibility, image scan |
| Release candidate | Load targets, AI evaluation thresholds, restore drill from last backup, manual smoke list |

Coverage: 90% branches for engines, no global percentage target elsewhere. A bug fix begins with a failing test.

## Usability

Before launch, watch at least five business owners who have never seen the product: sign up, add an item, send an invoice, record payment, find who owes money. No help given. Every place they stop is a bug.

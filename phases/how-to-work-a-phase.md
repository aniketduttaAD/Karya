# How to work a phase

1. Read the phase file and the module docs it touches.
2. Write the posting rules, permissions and test cases first.
3. Build one thin vertical slice end to end: migration → domain → action → screen → AI tool → test.
4. Widen the slice until the checklist is done. Keep `main` releasable; hide unfinished work behind a flag.
5. Run the exit checks. Record deviations in `docs/adr/`.
6. Push to GitHub, let Railway deploy, use it yourself there for real tasks for a few days, fix, then move on.

## Coverage of requirements

| Requirement | Where designed | Built in phase |
| --- | --- | --- |
| Single multi-tenant platform | 02, 05 | 00, 01 |
| No tenant can see another's data | 06, schema | 00, 01, every phase |
| Per-tenant roles and permissions | 06 | 01 |
| All user activity tracked | 06 | 00, 01 |
| Self sign-up | 14 | 01, 09 |
| Top platform admin panel | 10, 14 | 01, 02, 09 |
| Free, no paid plans | 01 | all |
| Easy UI, tours, FAQs | 09, 10 | 00, 03 onwards |
| Owner analytics | 10, 13 | 05, 08, 14 |
| Sales, pricing, offers, taxes | 11 | 03, 05 |
| Purchases | 11 | 06 |
| Stock, batches, serials | 12 | 04, 07 |
| Accounting | 12 | 04, 08 |
| Customers take payments | 11 | 05 |
| Emails and templates | 14 | 01, 05 |
| Scheduled jobs per tenant | 14 | 00, 01 |
| MCP access managed per site | 08 | 02 |
| Chat with tool calling | 08 | 02 onwards |
| Country neutral core, India pack | 11, 12 | 03, 08 |
| CRM, support, projects, portal | 13 | 10 |
| POS | 13 | 11 |
| Manufacturing, quality | 13 | 12 |
| Assets, HR, payroll | 13 | 13 |
| Automation, custom fields, migration | 13 | 14 |
| Deployed from GitHub to Railway, defined in code | 16, `.railway` | 00 |

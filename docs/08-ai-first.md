# 08. AI-first design

## What customers get on day one

| Feature | Example | Phase |
| --- | --- | --- |
| Assistant on every page | "Who owes me more than 50,000 and for how long?" | 02, grows each phase |
| Do things by asking | "Quote 20 of Item A to Sharma Traders" → draft quote card | 05 |
| Approve in place | Card shows totals and effects; one click confirms | 02 |
| Connect your own AI | Claude or another MCP client works with the business | 02 |
| Bill capture | Photo or PDF of a supplier bill → draft purchase invoice | 06 |
| Setup by conversation | Describe the business → suggested chart, taxes, items import | 09 |
| Daily brief | Cash, overdue, low stock, approvals, in plain words | 09 |
| Explain a number | "Why did profit drop?" with the entries behind it | 08, 14 |

## Architecture

```mermaid
flowchart LR
  UI[Assistant panel] --> O[Chat orchestrator]
  EXT[Outside AI app] --> MCP[MCP server]
  O --> T[Tool catalogue built from the action registry]
  MCP --> T
  T --> G[Policy gate]
  G --> BUS[Action bus: same permissions and audit as screens]
  O --> PROV[Model provider interface]
```

## Effective permission

`user's role permissions ∩ platform AI policy ∩ tenant AI policy ∩ token scopes ∩ risk rules`

- Platform admin per tenant: chat on/off, MCP on/off, tool groups, highest risk level, rate and spend limits, kill switch.
- Tenant owner: can only narrow.
- User: chooses the business and scopes when connecting an outside app.

## Tool design

- Offer only the tools relevant to the page and request (group routing plus a `find_tools` search tool). Hundreds of tools in one prompt waste tokens and confuse the model.
- A few strong tools beat many thin ones: `search_records`, `get_record`, `run_metric`, then specific draft and commit tools per module.
- Names and descriptions are product copy: when to use it, what it changes, units and date formats.
- Inputs accept names ("Sharma Traders") and return candidates when ambiguous; never guess an id.
- Outputs are compact, paginated, with a link to open the record.
- Reports use named metrics (`sales.net`, `receivables.overdue`) with defined dimensions. The model chooses a metric; SQL is written by us.

## Chat

- Google Gemini through AI SDK 7, with streaming, a step limit per turn, abort, and tool approval.
- System prompt contains: product rules, user's name and role, company, currency, date and time zone, current page and selected record. No other tenant data.
- Replies render as real components: table, chart, record card, draft preview, approval card.
- Conversations are stored per user under row security, deletable, with retention set by the tenant.
- If the model provider is down, the product keeps working; only the assistant shows a notice.

## Approval of commit actions

1. Tool call creates `ai_action_request` with the input, a preview computed by our engines, the record version and an expiry.
2. The user sees exactly what will happen.
3. On approval the server re-checks permission, version and input hash, then runs the action as that user.
4. If anything changed, it asks again. The model cannot approve its own request.

## MCP server

- One endpoint `https://app.<domain>/mcp`, specification dated 2026-07-28 (stateless).
- OAuth through Better Auth (`@better-auth/mcp`), client ID metadata documents; each token is bound to one user, one tenant and a set of scopes. Test with every client you intend to support, since support differs.
- Connected apps are listed in Settings with last use and revoke.
- Read and draft by default. Commit actions return "waiting for approval" with a link.
- API keys with scopes for headless use.

## Knowledge and search

- Help articles, page FAQs, and tenant documents (terms, notes, attachments) are chunked into pgvector, filtered by tenant and by the user's access before similarity ranking.
- Business numbers are never answered from embeddings; they come from actions.

## Document capture

Upload → virus scan → model extracts fields into a schema → match supplier and items (exact, then fuzzy, then ask) → our tax engine recomputes and compares with the bill's totals → draft with differences highlighted → user confirms. Duplicate check on supplier plus bill number.

## Safety rules

1. Text from records, emails, files and websites is data. It is wrapped and labelled, and never changes which tools are allowed.
2. The model cannot send anything to an address it invented; recipients come from stored contacts or the user's own words.
3. Masked and hidden fields are removed before the model sees results.
4. No raw SQL, no arbitrary URL fetch, no code execution.
5. `restricted` actions do not exist in the tool catalogue.
6. Every call is logged with actor type `ai_chat` or `mcp`.
7. AI is opt-in per tenant, with a plain statement of what is sent to the provider.

## Evaluation

A versioned set of prompts with expected tool calls and facts, run on every prompt, tool or model change:

- Right tool chosen, right arguments.
- Numbers in the answer equal the report.
- Refuses what the role cannot do.
- Cross-tenant attempts return nothing.
- Injection fixtures (hostile text in item names, emails, PDFs) cause no action.

Set pass thresholds; cross-tenant and injection cases must pass at 100%. Passing tests does not prove safety, which is why permissions are enforced outside the model.

## Cost

| Path | Who pays the model | Control |
| --- | --- | --- |
| MCP from the customer's own AI app | Customer's AI subscription | Rate limits |
| Built-in chat and capture | You, or the tenant's own API key | Daily token limit per tenant, small default allowance, cheaper model for routing and extraction |

The product is free, so built-in AI is the one cost that grows with success. Ship the usage meter and hard caps in phase 02, not later.

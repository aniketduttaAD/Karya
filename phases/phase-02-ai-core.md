# Phase 02. AI core: assistant and MCP

**Goal:** The assistant and an outside AI app can safely use whatever actions exist. Later modules get AI by registering actions.

**Needs:** Phase 01.

## Database

- [x] ai_policy, ai_conversation, ai_message, ai_action_request, ai_usage, embeddings

## Backend (`apps/server`)

- [x] Tool catalogue generated from the registry with group routing and `find_tools`
- [x] Policy gate (role ∩ platform ∩ tenant ∩ scopes ∩ risk)
- [x] Chat orchestrator with streaming, step limit, provider interface
- [x] Approval flow with preview, version and input hash
- [x] MCP server with OAuth, token bound to one tenant
- [x] Usage meter, daily caps, kill switch
- [x] Evaluation harness with isolation and injection fixtures

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [x] Assistant panel, approval cards, record cards
- [x] Settings → AI: connected apps, scopes, usage
- [x] Admin → AI policy per tenant

## AI

- [x] First tools: list and invite users (draft), read activity, search help

## Wiring

- [x] `/mcp` and `/api/chat` routed to the `ai` service
- [x] AI calls go through the same action bus, with actor type `ai_chat` or `mcp`

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Claude connects over MCP and can only see the chosen business
- [x] A read-only role cannot make the assistant change anything
- [x] Commit action cannot run without a person approving inside the ERP
- [x] Turning AI off for a tenant stops chat and rejects tokens immediately
- [ ] Isolation and injection evaluations pass 100%

Checked 2026-12-09: CI green on `b479dd5`, deployed to Railway, `GEMINI_API_KEY` set on `ai`. The two boxes above stay
open: CI covers them only with a scripted client and a scripted model. To close them, connect Claude to `/mcp` on the
deployed app, and ask the assistant real questions there. Decisions and omissions: `docs/adr/0003-phase-02-ai.md`.

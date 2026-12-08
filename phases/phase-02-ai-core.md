# Phase 02. AI core: assistant and MCP

**Goal:** The assistant and an outside AI app can safely use whatever actions exist. Later modules get AI by registering actions.

**Needs:** Phase 01.

## Database

- [ ] ai_policy, ai_conversation, ai_message, ai_action_request, ai_usage, embeddings

## Backend (`apps/server`)

- [ ] Tool catalogue generated from the registry with group routing and `find_tools`
- [ ] Policy gate (role ∩ platform ∩ tenant ∩ scopes ∩ risk)
- [ ] Chat orchestrator with streaming, step limit, provider interface
- [ ] Approval flow with preview, version and input hash
- [ ] MCP server with OAuth, token bound to one tenant
- [ ] Usage meter, daily caps, kill switch
- [ ] Evaluation harness with isolation and injection fixtures

## Frontend (`apps/web`; admin screens in `apps/admin`)

- [ ] Assistant panel, approval cards, record cards
- [ ] Settings → AI: connected apps, scopes, usage
- [ ] Admin → AI policy per tenant

## AI

- [ ] First tools: list and invite users (draft), read activity, search help

## Wiring

- [ ] `/mcp` and `/api/chat` routed to the `ai` service
- [ ] AI calls go through the same action bus, with actor type `ai_chat` or `mcp`

## Exit checks

All must pass before the next phase starts. The definition of done in `docs/04-engineering-standards.md` applies to every item above.

- [ ] Claude connects over MCP and can only see the chosen business
- [ ] A read-only role cannot make the assistant change anything
- [ ] Commit action cannot run without a person approving inside the ERP
- [ ] Turning AI off for a tenant stops chat and rejects tokens immediately
- [ ] Isolation and injection evaluations pass 100%

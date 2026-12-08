# 0003. Phase 02: assistant and MCP

Status: accepted.

## Decisions

- Model provider is Google Gemini (`gemini-4-hydrogen`, override with `AI_MODEL`), through the AI SDK's model interface.
- Any action with risk `commit` becomes an approval request. The person approves inside the ERP; the preview is recomputed
  and must match, which serves as the record version check. `restricted` actions are never offered.
- `identity.member.invite` is `commit` (was `restricted`), so the assistant can prepare an invitation.
- Outside apps register by Client ID Metadata Document only. Dynamic client registration is off.
- One MCP token is for one business. Membership, consent, policy and role are checked on every request.
- Scopes: `erp:read`, `erp:write`.

## Left out

- API keys for headless use.
- Help search matches words. `ai_document_embedding` exists but nothing fills it until there are documents to index.
- Admin cannot edit tool groups per business.
- Evaluation against the real model. The tests assume a fooled model and check that permissions hold.

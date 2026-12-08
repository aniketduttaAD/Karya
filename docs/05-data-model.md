# 05. Data model

`schema/001_core.sql` is the runnable foundation: tenancy, access, audit, jobs, AI, masters, both ledgers, stock and the sales invoice. Every other table below is added by its phase, following the same template.

## Rules for every table

1. `tenant_id uuid not null`; primary key `(tenant_id, id)`; `id` is `uuidv7()`.
2. Foreign keys include `tenant_id`, so a row cannot point into another tenant.
3. Row security enabled and forced; policies for `erp_app`, `erp_admin` and the migration owner.
4. Indexes start with `tenant_id`.
5. Money `numeric(18,4)`, rate `numeric(21,9)`, quantity `numeric(18,6)`.
6. Transactions store a snapshot of names, addresses and tax details as they were.
7. Masters are disabled, not deleted, once used.

## Database roles

| Role | Used by | Can |
| --- | --- | --- |
| `erp_owner` | `migrate` only | Own and change tables |
| `erp_app` | api, ai, workers | One tenant at a time, chosen per transaction |
| `erp_auth` | sign-in and sign-up code | Users, memberships, tenants; no business data |
| `erp_admin` | admin-api | All tenants; still cannot edit ledgers or audit |

Cross-tenant background work (the dispatcher and outbox relay) uses narrow database functions that return only ids, then switches into one tenant.

## Document template

Every transaction is a header table plus a line table with:

`id, company_id, branch_id, number, state(draft|posted|cancelled), party_id, posting_date, currency, fx_rate, totals, party_snapshot, source links, amends_id, version, owner_membership_id, custom`.

Line links (`order_line_id`, `delivery_line_id`) drive progress. "Delivered %" and "billed %" are derived from lines, stored as cache columns and rechecked nightly.

A database trigger blocks edits to posted rows and their lines, apart from settlement fields.

## Tables by module

| Module | Tables | Phase |
| --- | --- | --- |
| Platform | tenant, tenant_module, platform_user, platform_session, support_visit, feature_flag | 00–01 |
| Identity and access | app_user, auth tables from Better Auth, membership, role, role_template, role_permission, membership_role, data_scope, field_policy, approval_limit, record_share, sod_rule, api_key | 01 |
| Kernel | audit_event, idempotency_key, outbox, scheduled_task, job_run, notification, file, comment, tag, saved_view | 00–01 |
| AI | ai_policy, ai_conversation, ai_message, ai_action_request, ai_usage, ai_document_embedding, ai_capture | 02, 06 |
| Organisation | company, branch, fiscal_year, number_series, cost_center, dimension | 03 |
| Parties and catalogue | party, party_credit, party_account, address, contact, category, item, item_uom, item_barcode, item_company_default, item_variant_attribute, bundle_line | 03 |
| Pricing and tax | price_list, item_price, offer, coupon_redemption, tax_code, tax_template, tax_template_line, tax_rule, payment_term, terms_text | 03 |
| Accounting | account, gl_entry, payment_ledger_entry, journal_entry(+line), period_close, budget, bank_account, bank_statement_line, bank_match_rule, currency_rate | 04, 08 |
| Stock | warehouse, batch, serial_unit, stock_ledger_entry, stock_ledger_tracking, stock_valuation, stock_balance, stock_reservation, stock_entry(+line), stock_count(+line), repost_request, landed_cost(+line), putaway_rule, reorder_rule, pick_list(+line) | 04, 07 |
| Sales | quotation, sales_order, delivery_note, sales_invoice (each +line), shipment | 05 |
| Payments | payment, payment_allocation, payment_mode, payment_request, gateway_account, gateway_event, post_dated_cheque | 05 |
| Purchasing | purchase_request, supplier_quote_request, supplier_quote, purchase_order, goods_receipt, purchase_invoice (each +line), supplier_scorecard | 06 |
| Documents and mail | print_template, email_template, email_account, email_domain, email_message, email_event, suppression, inbound_message | 05 |
| Country (India) | in_gst_registration, in_hsn, in_einvoice, in_eway_bill, in_return_period, in_2b_line, in_tds_category, in_tds_deduction | 08 |
| CRM, support, projects | lead, opportunity, activity, pipeline_stage, ticket, sla_policy, warranty_claim, project, task, time_entry | 10 |
| POS | pos_profile, pos_session, pos_closing, pos_sync_batch | 11 |
| Manufacturing and quality | bom, bom_line, operation, work_center, production_plan, work_order, job_card, subcontract_order, inspection_template, inspection, non_conformance | 12 |
| Assets, HR, payroll | asset, depreciation_schedule, asset_movement, maintenance, employee, attendance, shift, leave_type, leave_ledger, leave_request, expense_claim, salary_structure, salary_component, payroll_run, payslip | 13 |
| Analytics and customisation | summary_* tables, report_definition, dashboard, automation_rule, automation_run, custom_field, webhook_endpoint, webhook_delivery, import_job, import_row | 14 |

## Merged records

| ERPNext | Here |
| --- | --- |
| Customer, Supplier | `party` with role flags |
| Item Group, Customer Group, Supplier Group, Territory | `category` with `kind` |
| Item Price per customer or batch | `item_price` with optional party and batch |
| Pricing Rule, Promotional Scheme, Coupon Code | `offer` |
| Sales Invoice, POS Invoice, Credit Note | `sales_invoice` with `kind` and `channel` |
| Several tax template doctypes | `tax_template` with `side` |
| Role Profile, Module Profile, User Permission | roles and `data_scope` |

Never merged: the ledgers, and quotation, order, delivery and invoice, because each has a different legal and stock effect.

## Custom fields

`custom jsonb` on masters and documents, described by `custom_field(record_type, key, label, type, required, options, show_in_list, searchable)`. Validated server side with a Zod schema built from the definitions. Searchable fields get expression indexes created by an admin job. Custom fields never take part in money or stock logic.

## Growth

- `gl_entry` partitioned by posting year, `audit_event` by month; a scheduled job creates partitions ahead (use `app.create_gl_partition` for the ledger).
- A global-unique constraint on a partitioned table must include the partition key. Keep idempotency in `idempotency_key`.
- Archive audit partitions older than the hot window to files; keep for the legal retention period.

## Migrations

- Plain SQL files, numbered, forward only, run by `migrate` before new code starts.
- Expand then contract: add column → deploy code that writes both → backfill in batches → switch reads → drop later.
- `create index concurrently` for large tables.
- CI applies all migrations to an empty database and to a copy of the previous release's schema with data.

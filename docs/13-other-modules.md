# 13. Other modules

Feature level. Before building each, read the matching ERPNext or HRMS source again and write its posting rules and test cases first.

## CRM

Lead → deal → quote. Pipeline board, activities and follow-up reminders, email logged against the party, web lead form, duplicate detection, lost reasons, conversion and forecast reports.
AI: summarise a customer, draft follow-up, "which deals have gone quiet?".

## Support

Tickets from email, portal and staff; assignment rules; SLA timers with business hours and holidays; canned replies; warranty linked to serial numbers; satisfaction rating.
AI: suggest a reply from help articles and the customer's history. A person sends it.

## Projects

Projects, tasks with dependencies, board and timeline, time entries, billing by time or milestone to an invoice, project profit from tagged costs.

## Customer and supplier portal

Magic-link sign-in with an external role. Customers see quotes (accept online), orders, invoices, statements, pay, raise tickets. Suppliers see requests for quote and orders. Every query is limited to their own party by data scope, enforced server side and tested.

## Point of sale

- Installable web page with a service worker and local database (IndexedDB).
- Shift open and close with cash count; multiple payment modes; returns; barcode; receipt printing; hold and resume.
- Offline: local catalogue and price snapshot, sales queued with client-generated ids; on reconnect each is posted once (idempotent). Conflicts (stock gone, price changed) are reported for a supervisor, not dropped.
- Offline sales use a reserved number block per counter, so numbering rules hold.
- Browser storage can be cleared by the user or the device. Show unsent count prominently and sync often.
- Posts the same `sales_invoice` with `channel = pos`.

## Manufacturing

Multi-level bill of materials with versions, operations and work centres, production plan from orders and reorder levels, material requirement, work order → material issue → job cards → finished goods receipt, scrap and by-products, operating cost, variance. Work-in-progress accounting.

## Subcontracting and quality

Subcontract order, send materials, receive finished goods with consumed material. Inspection templates for incoming, in-process and outgoing, accept or reject quantities, non-conformance and corrective action.

## Assets and maintenance

Capitalise from purchase, depreciation schedules (straight line, written down value), movement, repair, sale and scrap with gain or loss, maintenance calendar.

## HR and payroll

Employee records with restricted fields, onboarding and exit, shifts and attendance (with import), holiday lists, leave policies with a leave ledger, expense claims with approval and payment, salary components and structures with safe formulas, payroll run → review → confirm → accounting entry → payslips → bank file. Salary data is a separate permission group, masked by default, and never available to AI tools unless the user holds the permission.

## Analytics

Metric catalogue (name, definition, SQL, dimensions, permission), role dashboards, custom dashboard from metrics, report builder over allowed fields, scheduled email, drill-down. Nothing shows a number without a way to see its rows.

## Automation

"When *event* and *conditions*, then *actions*" built from registry actions and a safe expression language. Runs as a named automation identity with explicit permissions, with loop protection, rate limits, dry run and a run log. Approval workflows (multi-step, by amount or role, with delegation) use the same engine.

## Imports and migration

Wizard: upload → map columns → validate all rows → preview → run as a background job → error file → undo within a window for masters and drafts. ERPNext importer through its REST API or exports: masters, opening balances, open documents, stock opening; then reconcile trial balance and stock value against the source before go-live.

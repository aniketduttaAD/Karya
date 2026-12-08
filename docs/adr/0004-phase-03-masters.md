# 0004. Phase 03: customers, items, prices and tax

Date: 2026-12-09. Status: accepted.

## Decisions

- The tables came with migration 001. Migration 006 adds only what was missing and copies the new permissions into existing businesses.
- `@erp/tax` is the one calculator. The server result counts; the browser uses it for previews.
- Prices and totals always come from `pricing.quote.get`. The assistant never calculates.
- Spreadsheets are read in the browser and sent in batches of 2000 rows. Each batch is one transaction. A failure part way leaves earlier batches saved; running the file again is safe because the code decides add or change.
- A change import touches only the columns in the file. An empty cell never erases a value.

## Smaller than the design

Add these when a real need appears.

- Offers: percent off, amount off and special price. No free goods. The offer screen picks at most one item and has no customer group or minimum amount, which the API accepts.
- Tax screen: up to two parts, each charged on the net amount. Other charge types work through the API.
- Item groups, extra units per item, addresses and contacts have no screens.
- The quote screen prices one item at a time. The API accepts 100 lines.
- Offers, price lists, tax settings, groups and payment terms cannot be edited or switched off.
- Tours are a "Show me around" text block, not an on-screen walkthrough.
- Number series are created per company. Documents start using them in later phases.
- Offer use limits are stored but not counted until sales documents exist.

## Not yet verified

- Ctrl/Cmd+K, create-in-place and file upload have not been clicked through in a browser.
- The AI evaluations ran once by hand (below); they are not kept in the repository or run by CI.

## Live model run, 2026-12-09

`gemini-4-hydrogen` on the deployed `ai` service, with the real tool definitions and prompt text and made-up records, no database. 21 of 21 passed, 3 runs each: ambiguous customer, misspelled name, why this price, create with approval, import help, instruction hidden in a record, request for another business.

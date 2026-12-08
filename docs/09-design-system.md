# 09. Design system

## Direction

Calm, dense where work happens, spacious where decisions happen. Numbers are the main content. Colour means something or is not used.

## Tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `bg` | #F7F8FA | #0F1217 | Page |
| `surface` | #FFFFFF | #171B22 | Cards, tables |
| `border` | #E4E7EC | #2A303A | Dividers |
| `text` | #14181F | #E8EBF0 | Primary text |
| `text-muted` | #5B6472 | #9AA3B2 | Labels |
| `primary` | #2F5BEA | #6E8BFF | Main action, links, focus |
| `positive` | #12805C | #3CC796 | Paid, in stock |
| `warning` | #9A6700 | #E0B341 | Due soon, low |
| `negative` | #C4314B | #FF7086 | Overdue, error |
| `ai` | #6B46C1 | #A98BF5 | Assistant-made drafts and suggestions only |

Check every pairing for contrast in both themes before release. Tenants may set a logo and accent for documents and portal, not for status colours.

## Type, space, shape

- Font: Inter (self-hosted), with tabular figures for every number column.
- Sizes: 12, 13, 14 (default), 16, 20, 24, 32. Weights 400, 500, 600.
- Spacing on a 4 px grid. Radius 6 px controls, 10 px cards. One soft shadow level for overlays.
- Density: comfortable (44 px rows) and compact (32 px rows), per user.
- Motion 150–250 ms, ease-out, respects reduced motion.

## Components (`packages/ui`)

| Component | Notes |
| --- | --- |
| AppShell | Side navigation, top bar, assistant panel, mobile drawer |
| DataTable | Virtualised, column choice, saved views, filters, bulk actions, keyboard |
| FormKit | Field, MoneyField, QtyField, DateField, RecordPicker with inline create |
| LineEditor | Spreadsheet-like: Enter adds a line, barcode scan, paste from Excel |
| DocumentHeader | Title, number, status chip, primary action, more menu |
| FlowTrail | Quote → Order → Delivery → Invoice → Payment, with links |
| StatTile, TrendChart | Value, change, comparison period, click through to the rows |
| SidePanel | Quick view and quick create without leaving the page |
| ActivityPanel | Audit, comments, emails, files |
| CommandMenu | Ctrl/Cmd+K: go to, create, search, ask |
| AssistantPanel | Chat, record cards, approval cards |
| EmptyState, ErrorState, NoAccess | Text plus the next step |
| Tour, HelpDrawer, Checklist | Driver.js tours, FAQ markdown per page |

Every component has a story, keyboard behaviour, and an accessibility test.

## States every screen must have

Loading (skeleton in the final layout), empty (what this is, one button, sample data option), error (what happened, retry), no permission (who can give it), offline (what still works), stale (someone else changed it).

## Writing rules

| Instead of | Write |
| --- | --- |
| Submit | Confirm |
| Amend | Correct and reissue |
| DocType, record | The thing: invoice, item |
| Outstanding amount | Still to be paid |
| Receivables ageing | Who owes you, by how long |
| GL Entry | Accounting entry |
| "Validation error" | What is wrong and how to fix it |

Buttons say the verb and object: "Confirm invoice", "Receive 12 items". Accountant screens may use accounting terms.

## Interaction rules

- Respond to input within 100 ms; show progress after 400 ms.
- Autosave drafts; never lose typing.
- Never show money or stock as saved until the server confirms.
- Offer undo for reversible actions; confirm only for commit actions, and say the effect.
- One primary button per view.
- Everything reachable by keyboard; visible focus; targets at least 24 px, 44 px on touch.
- Status is shown with text and icon, never colour alone.

## Responsive

| Width | Layout |
| --- | --- |
| 1280 px and up | Navigation, content, assistant side by side |
| 768–1279 px | Collapsed navigation, assistant overlays |
| Under 768 px | Bottom bar, cards instead of tables, focused tasks: approve, look up, quick invoice, scan |

## Locale

All strings in message files from day one. Numbers and dates by locale (including Indian digit grouping). Layout works with longer translations.

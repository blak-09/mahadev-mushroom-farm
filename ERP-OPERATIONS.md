# First ERP increment · local review

## What's available

The existing farm workspace, login, report history, audit, drafts, workbooks and transaction API remain in use. No new route, role, table or database migration is required. The code has not been published.

1. As Administrator, open Administration → Settings → Master data. Manage named choices, deactivate obsolete names and set optional product rates. Save changes before navigating away. Retiring a name prevents new use and keeps existing history. A replacement name does not relabel posted transactions. Customer, supplier, room and batch links go to their existing registers. Category and tax lists are choices only. No tax liability is calculated.
2. In Daily Sales select the batch with room, then confirm the harvest flush, product, party and actual kg. Apply a previous or default rate only after checking it. Enter the primary box count and describe additional components using a plus sign and count. A trailing P is plastic. PB is counted separately with no inferred kg conversion. A question mark means the packing count needs review. Sales, Excel and PDF totals share this logic.
3. In Daily Expenses choose the report date, select a row and enter the amount in the template. Select the classification for the row. Show details for quantity × rate, supplier references, payment status, attachment and due date. Use the original detailed view for quantities other than one. Draft saves do not affect the ledger. Save posts the entries.
4. Monthly Excel exports the selected calendar month from saved expenses with a frozen heading, serial formulas, drop-down lists and daily and category totals. This is a newly generated report. Keep the source workbook for its original drawings and formatting. For full details and payment fields use the regular Excel export.

## Import controls

- Work on a private copy. In Excel Import select a macro-free XLSX up to 2.5 MB. The original file is attached to a confirmed upload, including hidden sheets. Remove any unrelated sensitive material first. Drawing references are removed only in the in-memory preview.
- The monthly template uses row 6 for headers and rows 7–506 for entries. Review all nine columns. Formula-only serial rows are ignored. An administrator can separately merge dropdown names into settings. This operation persists even if no entries are posted.
- Confirm that Name / Firm Name refers to a matching supplier. Separate mixed classifications before importing and select the appropriate classification. The monthly template has only an amount, recorded as quantity one times the amount. Payment mode alone does not establish payment. Verify and reconcile separately. Do not reimport a summary or a monthly export as another copy of detailed transactions.
- Match sales batch + room, flush and party to existing registers. Check date headings, amounts, stock and settlement details. Correct errors in a copy and reopen it. Confirm once. The server rejects duplicate transactions, an existing import ID and locked dates. All writes and the source attachment share one transaction. There is no one-click undo for a committed import.
- Reconcile the posted count and totals with the source before further posting. Use the audit history and source attachment to investigate discrepancies.

## Storage and release

The existing farm settings record holds master choices and inactive lists. Supplemental expense fields use a private settings key per expense UUID, written in the same transaction. Encrypted application backup and restore include these keys. Protect both the archive and its independent key. A Git bundle only recovers code.

Run node tests/integration.mjs, node tests/hosting.mjs and node tests/migration.mjs. Run TypeScript and a clean production build in an isolated copy without environment files. On Windows with existing PostgreSQL binaries and Chrome use node tests/local-postgres-check.cjs --login --browser in that copy. It uses a disposable database and needs port 3000 free.

Before publishing, take and restore-test a separate private production backup, reconcile synthetic acceptance tests, review the change list and obtain release approval. A push to the connected production branch can trigger Netlify automatically. Keep secrets out of Git. Verify anonymous denial, authorized access, exports and logout on the reviewed release. For rollback pause writes, preserve a fresh backup and restore the previous Netlify release. Older versions ignore supplemental fields and omit them from backup. Keep the newer backup tooling available. Never restore a database over intervening transactions without reconciliation.

## Verification record

- 38 automated tests passed. Coverage includes account restrictions, stale writes, import overwrite refusal, packing, date range, amount handling, report output, and encrypted backup with supplemental metadata.
- Production webpack build, TypeScript, offline hosting checks and initial migration comparison passed. There are 18 application tables plus Prisma migration history.
- On disposable loopback PostgreSQL the migration, concurrent writes, independent cold restore, synthetic administrator session, settings and expense metadata reload, monthly Excel download, duplicate batch refusal and signed-out GET/POST denial passed.
- A fresh local Chrome session verified 11 visible Sales fields, nine Expense fields, a decimal expense saved and reloaded, and horizontal grid scrolling at 390px. This is a smoke test. It does not establish full mobile usability.
- The supplied workbook was inspected locally for layout and header compatibility. Its entries were never posted. Production data, live recovery and production deployment have not been tested in this increment.

## Remaining work

Phase 1 still needs full workflow acceptance, including discount/return and invoice handling, recurring expense and approval flows, and full spreadsheet parity. Phases 2–7 are pending. The existing operational ledger and reports do not constitute double-entry statements. No valuation has been posted. Moving weighted average will require costed stock movements with unknown historical costs flagged. See ERP-AUDIT.md for the sequence and release gates.

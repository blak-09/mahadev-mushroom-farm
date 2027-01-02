# Farm ERP gap analysis · baseline d5177ee

Reviewed before implementation. The current Next.js workspace uses client-side page selection, a shared grid and reports, NextAuth credentials and a farm API backed by Prisma/PostgreSQL. The farm schema has 18 application tables, 10 foreign keys and one applied migration. Schema inspection does not establish that historical balances or records are correct.

|Phase|Keep|Gap and acceptance gate|
|---|---|---|
|0|Existing brand, navigation, auth routes, revision checks, advisory lock, audit and restore tools|Verified a local full-history Git bundle. This protects source only. Before production schema edits take a separate private database backup and verify restore on an isolated instance.|
|1|Daily and monthly grids, draft recovery, formulas, filters, export, company settings|Align eleven sales columns and nine monthly expense columns with source. Batch + room and harvest flush confirmed. Split boxes and plastic counts without deriving kg. Replace free text repetition with managed choices. ExcelJS fails on drawing metadata. Validate dates, categories, amounts, duplicates and source rows before atomic import. Round-trip templates and test access.|
|2|Customers, suppliers, initial amounts and linked payments|Add purchases, returns, allocation of advances and split payments. Reconcile partial receipts with invoice balances and ageing.|
|3|Existing transaction register and cash/bank views|Introduce durable source-linked balanced postings, reversals, chart, journals, general ledger and trial balance. Check decimal rounding and idempotency on retries.|
|4|Rooms, batches, flushes, harvest, waste and inventory movements|Reconcile accepted harvest and stock issues. Moving weighted average by stock item and compatible unit. Missing historic costs remain unknown. Test backdated adjustments and negative stock.|
|5|Operational summaries|Derive financial statements from postings. Reconcile bank, exclude transfers, verify assets equal liabilities plus equity and lock periods.|
|6|Existing expense treatment and party references|Add attendance, payroll, asset lifecycle, budgets and configurable taxes. Verify single recognition per source.|
|7|Dashboard, reports, account controls, audit trail, backup scripts|Expand role matrix at API and UI, alerts, drill-downs, report grouping, restore history and pagination. Exercise desktop, mobile, denial and restore tests.|

Use synthetic fixtures only. No sample parties, prices or workbook records in source. Preserve legacy names and references when retiring choices. Test each phase before starting its successor. The deployment branch auto-publishes on push. Keep local until verified, then back up, rehearse migrations and restore, review the diff and release. Roll back code to the verified prior release and reconcile intervening writes before any database recovery.

## Follow-up review against 27c7fc6

The original roadmap ends at Phase 7. The following checks cover the integrated local build. See [the operating guide](ERP-OPERATIONS.md) for entry, import, accounting and report workflows.

|Phase|Verified coverage and changes|
|---|---|
|0|Reviewed the existing branch, schema, API, roles, screens and tests. Exercised the migration on an empty local cluster. Restored a synthetic backup on a separate instance and verified rollback of a failed restore.|
|1|Preserved the 11-column Sales and 9-column Expenses grids. Extended import detection to the branded daily expense sheet and excluded signing lines. Added default party terms and optional company email, PDF footer and invoice prefix.|
|2|Verified multi-item purchases, returns, partial receipts, split payments, advance allocation, duplicate protection and outstanding balances. Added one-off expense firms to report filters.|
|3|Verified journal balancing, reversal and reconciliation. Single-row save and delete targets include the record ID. Daily register details support an optional correction reason.|
|4|Verified harvest, stock movements, weighted cost, returns, loss, physical count and negative-stock denial. Finance now displays inventory value with incomplete valuation treated as unknown.|
|5|Verified P&L, cash flow, balance sheet, bank review and period lock. Finance requests the same posted earnings calculation for the selected dates. Operating surplus stays separate.|
|6|Verified employee attendance, payroll approval and settlement, budget warnings, asset depreciation and reviewed tax classifications. Added approved payroll preview and PDF, Excel and CSV downloads.|
|7|Added department, category, payment mode and derived status filters for applicable reports. Added receipts and payments trends and sales by product. Grouped chart input by date once per series. Verified mobile staff entry, authorization denials, notification status and activity search.|

### Technical handoff

- No new database schema, migration, public page, role, permission grant or environment variable. The existing farm API serves the ledger-authorized profitSummary query and workforce-authorized payroll exports. Both check the requested revision. The new lib/payroll-report.ts module uses approved worksheets, their original journal references and linked settlements. No payroll document is added to shared report history.
- Local evidence includes 104 passing automated tests, a TypeScript check, a production webpack build, and the disposable PostgreSQL and Chrome suite. The temporary database cluster was removed. Records, credentials and workbooks from production were not used in these tests.
- Before release, verify private production backup coverage and restore access separately. Review changes including the new payroll module. Push only an approved release to backend/postgres-checks on the Farm repository. Netlify builds automatically. Verify the published commit, sign-in, anonymous API denial, and read-only report totals for an approved date range. See [Netlify instructions](FARM-NETLIFY.md).
- For rollback, republish the previous known-good Netlify release and revert the corresponding code change on the production branch. Preserve intervening transactions. No database rollback is required for this change. Existing IDs and postings remain the source of truth.

### Boundaries

The test run does not certify historical balances, large production workloads, provider backup schedules or tax compliance. Obtain accountant review of tax settings, asset journals, opening balances and any unresolved valuation warnings. Fixed INR, India time, date display and weighted-average costing remain in use. Changing the branding image still requires a reviewed asset change. Company spreadsheet imports require a preview and human reconciliation. Summary files and private draft exports are not source ledgers.

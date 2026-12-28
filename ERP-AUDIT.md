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

# Mahadev Mushroom Farm

Hosted access requires server-only production settings `AUTH_URL`, `AUTH_SECRET` and `DATABASE_URL`. Use the restricted Supabase farm_app role with the farm schema and verified TLS. Missing configuration leaves the workspace unavailable. The empty shell is confined to the explicit development preview on loopback. See [local Supabase setup](LOCAL-SUPABASE.md) for Windows-specific instructions.

See [Step 3 engineering and operator notes](STEP-3.md) for the initial migration, offline administrator controls, upload limits and release blockers. The local launcher does not run migrations or provision an administrator automatically.

## Open the local application

Read [Vercel readiness and access review](DEPLOYMENT-AUDIT.md) before hosting. The source has changed. An existing server or .next build may still use the old authentication and backup rules. Use an approved fresh build before relying on the changes.

For an already provisioned local installation, **Start Farm.cmd** runs the built version at [the farm workspace](http://127.0.0.1:3000). Local PostgreSQL uses port 55439. The Windows launcher loads the local environment from %LOCALAPPDATA%\MahadevFarm outside this project. Keep both ports private. Only the local launcher should use FARM_LOCAL. The application no longer lets a visitor create the first administrator. A new installation requires separately approved provisioning by the database owner. There is no default account.

## First day

1. Review Settings and Report Templates. Use User Management to create separate staff accounts. Give editing staff the Accountant role.
2. In Room Management, enter a room name such as R6 and a status. Save. Add a batch with a unique identifier such as B26, room, start date, mushroom type and status. The same room can have successive batches.
3. Add customers and suppliers under Finance. Record opening balances only where known. The ledger assumes positive amounts owed.
4. Post Daily Harvest or opening stock before sales. For a finished batch, enter the same item name and kg unit in Inventory Movements. Harvest is already net of its recorded wastage. Use a separate wastage movement only for additional stock losses.
5. Select a date in Daily Sales. Choose the batch and customer or paste a rectangular Excel range starting at the intended cell. The company report uses the first eleven columns. Show payment details for the initial amount, method and due date. A blank status stays unknown. Click **Save** to post all filled rows together. Check totals in Monthly Sales and Cumulative Sales Report.
6. Record purchases under Daily Expenses. Classify inventory, capital, depreciation and ordinary expenses explicitly. Quantity times rate is the line amount. For lump sums use quantity 1. For later collections or payments, use Payment Tracking with the correct invoice and a new reference. Never repeat the amount already recorded at entry.
7. Check reports before finalizing. Save posts entries, draft autosave does not. A finalized daily report is locked until an administrator reopens it. Use Report History to reproduce the saved report content. Opening the PDF preview also records a report for editing roles.
8. An administrator with an independent backup key configured can export a small encrypted archive. Local restore replaces farm records, workbooks, reports, settings and attachments. Accounts, authentication counters and audit history stay in place. Hosted web restore is disabled. Legacy signed archives are plaintext and cannot be restored by this version. Preserve them securely until a separate conversion is reviewed. Use managed database backups for full recovery.

## Workbook behavior

The operational grid validates posted records. The full Univer editor in All Workbooks supports separate multi-sheet spreadsheets with formulas, formatting and version history. Save before switching screens. Freeform workbooks are independent of accounting entries. The importer can retain a workbook or map an individual sheet to sales, expenses or harvest. Review dates, column assignments, rejected rows, duplicate warnings and cached formula results. The original upload is retained on successful import. Use only trusted files up to 2.5 MB per file and 4 MB per complete request including encoding. Verify exported files in desktop Excel.

## Rebuild for Windows x64

Use Node 24 and npm. The following is for a separately authorized Windows installation only. Local setup initializes a database and secrets if missing. It does not provision users. Do not use the Windows setup on Vercel.

```powershell
npm.cmd ci --legacy-peer-deps
node db.mjs setup
npm.cmd run build
node launch.mjs start
```

The local development launcher is **node launch.mjs dev --webpack**. The offline checks are **node tests/integration.mjs**, **node tests/hosting.mjs** and **node bundle.mjs --check**. Tests use synthetic fixtures and in-memory request handling. They require no farm accounts or database. The original logo is stored in public/logo.png.

## Limits before financial use

- This is a local build. Have the accountant reconcile trial records, approve the templates and supply the missing original Excel files. Report layouts follow the written specification. Font coverage, custom workbook formatting and formulas, wide tables and date-wise layouts can differ from Excel. PDF uses standard Latin fonts.
- Profit reporting is provisional. Automated inventory valuation, cost allocation, tax, audited financial statements and bank reconciliation are outside the implemented calculations. The policy text in Settings records decisions without executing them. Other income and expense entries should only be recorded once.
- Stock is checked by date, item, batch and unit. Partial and unknown production stay distinct. Explicitly record verified opening stock to resolve shortages. Sales and harvest remain separate. Payment methods other than cash, bank transfer, cheque and UPI are excluded from bank and cash balances. Unknown settlement can leave outstanding amounts indeterminate.
- Operational and custom workbooks use different editors. Default report lists come from records. Presentation support is partial for Excel imports and exports, customized layouts and per-sheet styling. Duplicate matching can reject genuinely identical transactions. An encrypted restore is a replacement, with no merge.
- This build uses Auth.js credentials and a bundled PostgreSQL distribution with prerelease package versions. Review dependency versions, access control, session and password recovery, file scanning, backup scheduling and restore drills before any production rollout. Viewer accounts can list and download finalized daily reports only. Use only with trusted local staff. No remote deployment, AI service or scheduled backup is configured.

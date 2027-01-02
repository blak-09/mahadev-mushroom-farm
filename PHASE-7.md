# Phase 7 · Farm management

## Operating guide

Use Reports → Reports Center to search registers by name or group, apply filters and inspect the table. Download CSV, XLSX or PDF. Use Print via PDF to print the full report through the preview. The cash flow, balance sheet and P&L links open the existing posted statements. Operational estimates in Business Analytics exclude manual journals and closing adjustments. An administrator can compare saved budgets against the full budget period overlapping the selection. The separate temporary comparison uses only the selected period.

Open the bell to review or filter alerts, open a related register, mark a notice as read or dismiss a failed-save reminder. Read markers use up to 2,000 per-account fingerprints in tab session storage. History holds up to 200 notices observed since loading, in memory. A read marker does not resolve the underlying condition. A missing entry or a negative cash register is a prompt to investigate. No physical cash count is inferred. Bank alerts refer to the most recent saved reconciliation. No external messages are sent.

Administration → Activity Logs searches user names, actions, targets and numeric event IDs. Older and Newer page through 50 events at a time. Expand an event and select Show changes for recorded details. Login and file events do not have row changes. Backup & Restore shows completed server archive exports and restores. An export event does not establish that the file was saved or tested.

## Access model

| Profile | Access |
| --- | --- |
| Owner | Same full controls and visibility as Administrator |
| Administrator | Existing administrative, approval, finance, workforce, report and user controls |
| Accountant | Existing operational and accounting access, including register exports. No administration, payroll, backups or activity log |
| Sales Staff | Customer, sale and incoming receipt entry. Batch names and products for reference. No expense or supplier records |
| Production Manager | Rooms, batches, flushes, harvest, stock usage and wastage. No financial registers or unit costs |
| Viewer | Existing finalized reports only |

The two staff workspaces allow new entries only. Ask an administrator to correct a posted record. Refresh before posting if another session changed records. Role updates invalidate existing sessions. No accounts or permissions change on deployment.

## Storage and release

No schema migration or new environment variable is required. The existing PostgreSQL role enum stays unchanged. Owner uses the Administrator base role. Both restricted profiles use the Viewer base role. Their profile assignments live under separate access keys in Settings. The API checks the current assignment and returns a restricted projection. App archive restores leave these keys, identities and audit history alone.

Before a code rollback to a version that does not recognize these profiles, disable the two scoped staff profiles and verify session invalidation. Older versions would treat them as Viewers and allow access to finalized reports. Keep the access keys with the user table during database transfers.

Before production release verify a private database snapshot and rehearse recovery in isolation. Use the existing backup procedures. The encrypted application archive needs the separate FARM_BACKUP_KEY and does not replace a whole-database backup. Hosted web restore remains blocked. Scheduled provider backups must be verified independently. Never place archives, passwords or keys in source control.

## Local verification

Run `node tests/integration.mjs` for deterministic checks. In a separate clean local build without production environment files, use `node tests/local-postgres-check.cjs --login --browser` for the disposable cluster and browser checks. Keep this process separate from the production database. The production branch auto-publishes when pushed.

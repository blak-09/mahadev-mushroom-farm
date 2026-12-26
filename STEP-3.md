# Step 3 — local engineering review

## Disposable PostgreSQL verification

On Windows, run `npm run test:postgres` with the existing dependencies. This uses the bundled PostgreSQL binaries and creates a temporary, loopback-only cluster with local trust authentication. Use a trusted workstation. The runner checks the server address, port, data directory, database name and empty public schema before migrating. It runs the farm handlers directly with a synthetic actor and checks the following operations.

- Two expense saves at the same revision. One commits, the stale save returns HTTP 409, and retrying after refresh records the other expense once.
- A two-row edit whose second supplier reference is invalid. Both original expenses and their two audit events survive.
- A cold backup restored into a separate directory and restarted on a different loopback port. The migration, actor, audit records and both expense amounts survive.
- Application archive restoration in a transaction. An invalid reference rolls back deletions. A valid restore reproduces the complete original expense rows.

The runner shuts down the temporary cluster and removes its files. Browser session issuance and provider-managed backups require separate checks.

**Release decision — hold.** Work was confined to source and local synthetic tests. No database was initialized, queried or changed. No account, credential, grant, software installation, external service or deployment was created. No provider settings were changed. An already running server and existing production build do not incorporate these source changes.

## What passed

[Local results](test-results/step3-checks.txt) include 22 passing tests, TypeScript, source bundle checks, the in-memory Univer bundle, lock review and schema-to-SQL comparison. Use the following checks in a clean local copy with the existing dependencies. No application environment file is needed.

```text
node tests/dependencies.mjs
node tests/hosting.mjs
node tests/migration.mjs
node tests/integration.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node bundle.mjs --check
```

- [Initial migration](prisma/migrations/0001_initial/migration.sql) matches the current Prisma PostgreSQL model from an empty schema. The comparison found 18 tables, 10 foreign keys and 34 indexes. No roles, grants, accounts or seed rows are provisioned. The migration prevents deleting invoices with linked payments and adds stable ordering indexes. The SQL is versionable in source control and excluded from CLI upload. Migrations belong to the separate database operator release job. The local comparison checks the initial schema only. When a second migration is added, replace this initial-only comparison with an applied-history drift check.
- [Administrator policy](scripts/admin-policy.ts) and [interactive tool](scripts/admin.ts) implement offline bootstrap and recovery. Neither mutation was executed. The web application and CLI share the same password-hash implementation. The CLI is excluded from the Vercel upload and is never part of the build.
- [Authentication checks](lib/login.ts) cover setup rejection, missing or disabled users, verifier outcomes and rate-limit denial with synthetic doubles. No password hashes or live session tokens were created. The existing role checks cover anonymous access, stale identities, finalized-only viewer downloads, accountant writes, administrator actions and denied operations.
- [Backup tests](tests/engineering.test.ts) exercise real AES-GCM encryption and decryption using a fixed public algorithm-test vector only. They reject malformed tags, different test material, changed ciphertext and unapproved tables. A synthetic amount of 26,680, quantity of 166 and example attachment survived restoration into in-memory tables. No runtime key was set. Hosted web restoration stays disabled.
- [Cursor pagination](lib/pages.ts) and [client assembly](app/load-pages.ts) split register and metadata responses, validate revisions and account identity, and withhold partial results. The test reconstructed 1,201 distinct synthetic rows spanning more than 4 MB with 12 continuation requests and detected revision changes. Grid and report views render 50 rows per page while totals include all rows. Edits and draft saves send only changed rows. Payment, batch and cumulative-report lookups now use grouped indexes.
- [Workbook inspection](lib/xlsx-safety.ts) runs before browser parsing and before uploaded XLSX storage. Checks include ZIP structure, CRC, actual and declared decompression sizes, entry paths and counts, external relationships, macros, selected active formulas, XML depth, cells and merged ranges. Standard synthetic Excel exports passed. Truncated, overly compressible and out-of-range synthetic workbooks were rejected. PDF and image uploads have additional structural checks. These safeguards cannot certify malware-free content.

## Administrator procedure for a separately approved operator

1. Verify the applicant's identity, approval ticket, database host, database name and schema through an independent channel. Use an audited, trusted terminal with screen capture, logging and session recording of sensitive input disabled. Keep a separate authorized database recovery path.
2. Use the approved source revision on a trusted workstation with Node 24, installed dependencies and a generated Prisma client. Supply only the approved direct database connection via the operator's protected process environment under DATABASE_URL. Never put passwords in command arguments, source files or chat. The tool refuses CI, Vercel and noninteractive terminals. Remote targets require strict TLS. The CLI accepts only the connection parameters allowlisted in the policy module.
3. For an empty user table, the future approved command is `npm run admin:offline -- bootstrap --apply`. For a verified, existing, active administrator, use `npm run admin:offline -- recover --apply`. Recovery does not reactivate disabled accounts, promote staff, change usernames or create a new administrator. If no active administrator exists in a nonempty database, stop and use a separately reviewed owner-led recovery process.
4. Enter the authorized operator reference and exact username. Verify the displayed target before typing the full confirmation. Enter the new 16–128 character password twice through the hidden terminal prompt. No password is printed or passed on the command line. The transaction locks against concurrent administrative writes, verifies the actual database and schema, checks account state and records the change with the operator reference. The reference is self-reported, so retain independent operator audit records.
5. Confirm the audit event and verify sign-in in a fresh private session. For recovery, confirm the old password fails and a previously signed-in session loses API access. Remove the process-scoped database access and close the operator session. Never leave the owner connection in the hosted application.

## Dependency review and release blockers

The offline review checked 39 direct dependencies against the installed versions and 575 lock entries. It verified expected registry and integrity metadata, bundled-package ownership, direct peer versions and Node engine ranges. It did not verify downloaded tarballs against a fresh registry or consult a current vulnerability database. The project uses legacy peer resolution. The existing installed saxes and semver packages are now declared directly. No package was installed.

- Auth.js remains at next-auth 5.0.0-beta.32. The login adapter is isolated, but changing authentication libraries without a tested migration would risk existing sessions. Review support status, security advisories, MFA requirements, synchronous hashing under load and actual cookie behavior before approval.
- Six deprecated transitive dependencies remain in the ExcelJS dependency tree. They are fstream, glob, inflight, lodash.isequal, rimraf and uuid. The lock explicitly warns about glob security issues and inflight memory leakage. Review current advisories using an approved offline advisory snapshot or separately authorized service. Review Prisma, esbuild and protobufjs install hooks before a clean install. Do not force incompatible transitive upgrades.
- The machine exposed Windows Node and PostgreSQL tooling, with no usable clean Linux environment established. No clean install, full Next production build or browser session issuance was attempted. Validate a clean Linux Node 24 build, Prisma engine generation, artifact tracing, PDF fonts and image assets, and hosted origin/CSRF behavior separately.
- Apply the migration only to an approved empty disposable PostgreSQL database first. Do not apply initial creation SQL over an existing installation. Compare any existing database to the schema and reconcile missing indexes and payment constraints before an owner-approved baseline. Confirm duplicate writes, invoice deletion protection, migrations, backup rollback, concurrent authorization changes and shared login throttling against PostgreSQL.
- Repeat recovery with authorized isolated test identities and keys. Verify the full database backup restores users, audit events, attachments and financial balances. Measure recovery time and acceptable data loss. Application archives exclude users, login counters and audit history. Preserve legacy plaintext archives privately until an approved conversion. No managed backup was configured.
- Pagination controls individual responses and displayed rows. The client still assembles the entire permitted dataset for calculations. Some server reports and validation operations also load full registers. Test memory, request count, query time and concurrent writes with realistic maximum synthetic volumes. Combined requests and responses remain capped at 4 MB and files at 2.5 MB. Workbook checks cap expanded content at 24 MiB total and 12 MiB per entry, 512 entries, 64 worksheets, 200,000 cells, 20,000 rows and 256 columns per sheet. Some complex but legitimate spreadsheets will need simplification.
- No antivirus or file sandbox was installed or contacted. Approve a scanner or a documented trusted-file policy before accepting external uploads. Limit access to approved operators. Approve accounting templates, report visibility, retention, costs and privacy before real records are introduced.

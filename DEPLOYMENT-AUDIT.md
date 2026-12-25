# Mahadev Mushroom Farm — Vercel readiness review

**Step 3 update.** Read [the local engineering report](STEP-3.md) and [test output](test-results/step3-checks.txt) first. The initial SQL and offline administrator utility now exist. Synthetic tests cover archive encryption and restoration into in-memory tables, paginated responses, upload rejection and the login adapter. The original review below describes the earlier baseline. Live PostgreSQL, browser authentication, full recovery and a clean Linux build remain unverified.

**Decision — hold deployment.** The source has been hardened locally. No deployment, Vercel project inspection, cloud change, paid service, account provisioning, database operation, software installation or credential issuance was performed. This review does not certify a running system. The previously built local server may still run the old code. Keep it private. A fresh approved build and restart are needed to activate these changes.

## Release gates

| Priority | Blocker | Evidence needed before release |
|---|---|---|
| Critical | Identity and administrator ownership | Verify the owner of an existing administrator, or arrange separately authorized offline provisioning in the target database. Check for unexpected prior administrators. No public setup path or default credentials remain. An empty database has no sign-in path. Verify sign-in, expiry, sign-out, revocation and recovery with approved isolated test identities. |
| Critical | PostgreSQL and data location | Approve region, database owner, TLS, connection pool, access scope and retention. Review an initial migration or baseline against the schema. No migration has been applied or tested here. The build runs no database setup. Keep preview and production databases separate. |
| Critical | Runtime secrets and origin | Supply the server-only configuration below through approved channels. Confirm canonical host, forwarded headers, cookie security, CSRF and sign-in under the actual proxy. Do not expose preview builds to real records. |
| Critical | Recoverability | Approve managed full-database backups, recovery objectives, access and key custody. Complete a separate restore drill in an isolated environment, including user accounts, audit records, attachments and reconciliation. Validate archive encryption and tamper rejection with approved test keys. |
| High | Hosting validation | Review the actual source manifest, dependency lock and advisories. Run a clean Linux Node 24 install, Prisma generation, Next production build and isolated runtime verification under separate approval. Check function size, PDF fonts, logo, XLSX, editor assets, concurrency, timeouts and maximum realistic datasets. No live provider configuration was checked. |
| High | Business readiness | Confirm that a finalized report constitutes approval for all viewers. Daily reports can include customer and supplier information. Obtain accounting and privacy approval for reported fields, policy and exports. |

## Findings and fixes

| Area | Finding and change | Residual risk |
|---|---|---|
| Admin bootstrap | The anonymous credentials callback could create the first administrator. Removed account counting and first-visitor setup in both server and UI. Legacy setup submissions are rejected. | Initial provisioning and recovery belong to an authorized owner. Older builds retain their former behavior. |
| Authentication | Auth.js uses an explicit origin, HTTPS cookies for hosted access, a required secret, a database recheck and a user update timestamp on sessions. Disabled, changed and unknown users fail closed. The process-local attempt counter was replaced by bounded shared PostgreSQL counters. | Authentication SQL and cookie lifecycle require real integration tests. Shared limits can affect unrelated users. The existing password hash scheme, synchronous verification, prerelease Auth.js and absence of MFA need review. |
| Authorization | Central role checks precede resource access. Viewer responses contain only their identity and finalized report metadata. PDF and Excel access rechecks the finalization lock. Admin-only operations include account changes, audit detail, configuration, reopening, backups and adjustments. Draft namespaces are scoped per user. Sensitive writes recheck active role inside the transaction. | Single-company database. Accountants share operational records, files and workbooks. No row-level tenant isolation. Do not mix companies. Staff can finalize reports. Downloaded copies cannot be revoked. |
| Secrets | Removed the web runtime fallback to the Windows credential file. Windows startup is separate. No public environment variable holds farm secrets. Errors returned by the API are bounded and database details suppressed. | No remote secret inspection or historical repository scan was performed. Rotate any suspected prior exposure under separate authorization. |
| Storage | PostgreSQL remains authoritative for records, snapshots and private attachments. No uploads go into public assets or function-local files. Attachments have matching extension and signature checks and use authenticated attachment delivery. Audit detail is fetched on demand. | File signatures do not scan malware or validate archive contents. Treat uploads as trusted-only until file scanning and workbook expansion limits are approved. Data, snapshots and exports are still buffered. Large register loads require pagination before scale-up. |
| Backups | Replaced cleartext signed JSON using the session secret with versioned AES-256-GCM archives using a distinct key. Tables and settings are allowlisted. Hosted web restore is denied. Local restore authenticates before replacement in a transaction. Missing key disables archive export and restore. | Archive limit is below 4 MB including encoding. Excludes identities, audit logs and authentication counters. Legacy plaintext backups are not accepted. Keep old archives protected pending reviewed migration. No managed backups were enabled. |
| Hosting | Node runtime, explicit Prisma generation, Univer bundle generation, PDF assets included for tracing, Windows-only database package optional, no embedded Linux server dependency, no automatic schema changes. Added upload exclusions and source checks. | CLI ignore rules are not a substitute for reviewing Git deployment contents. The allowlist test approximates path matching. Framework and provider builds remain unverified. |

## Runtime contract

- **AUTH_URL** must be the exact canonical HTTPS origin without trailing slash or path. Use one origin per environment. Aliases must resolve to the canonical site before sign-in.
- **AUTH_SECRET** is a separate, high-entropy server secret of at least 32 characters. **FARM_BACKUP_KEY** must be an independent 32-byte secret represented by 64 hexadecimal characters. Keep managed recovery material separately. Never put either in client variables or source control.
- **DATABASE_URL** must identify approved non-loopback PostgreSQL with explicit sslmode=require and sslaccept=strict. Verify certificates, least privilege, pool compatibility and timezone. The shared limiter writes reserved auth counters in Settings. Avoid ad hoc updates that bypass the user timestamp.
- **VERCEL_ENV** must identify production. Nonproduction access is blocked unless FARM_ALLOW_ISOLATED_PREVIEW is explicitly set to yes. That flag cannot prove isolation. Leave it unset until an operator verifies separation. Never set FARM_LOCAL on hosted environments.
- No Vercel token is required by the application. No cloud database or object storage was provisioned. The application enforces a 4,000,000-byte request and response ceiling and 2,500,000-byte file ceiling. Base64, mapped rows and workbook snapshots count toward the request. A large combined request can be rejected even when the original file fits.

## Local verification

The test process receives an allowlist of OS variables and a local-mode flag. Tests use in-memory synthetic principals, requests, rows and database doubles. No real sign-in, session cookies, passwords, grants or live database were used. The actual route modules were also invoked without configuration.

| Check | Evidence |
|---|---|
| Anonymous and unconfigured | Farm endpoint returned 401. The unconfigured sign-in endpoint returned 503. Anonymous file, backup and write requests were rejected. |
| Unauthorized | Viewer writes, raw resources and unfinalized downloads returned 403. Accountant access to other drafts, audit detail, backups and administration returned 403. Invalid origins were rejected. |
| Authorized | Viewer listed finalized metadata and downloaded an XLSX that was reopened and checked. Accountant posted a synthetic room and read a fixture attachment. Administrator read metadata and saved fixture preferences. These are handler tests with injected actors. |
| Additional checks | Revocation before commit, adjustment restrictions, incompatible backup structure, missing backup key, hosted restore denial, attachment mismatches, oversized payloads, financial calculations, XLSX and PDF tests. |
| Hosting | TypeScript no-emit check, in-memory editor and application bundles, package roots, output exclusions and limited static secret-pattern scan. No Next production build was run because the framework can generate signing material and the request excludes creating credentials. |

See [access test output](test-results/access-checks.txt), [hosting checks](test-results/hosting-checks.txt), [request tests](tests/access.test.ts) and [offline runner](tests/integration.mjs). The captured output is local and excluded from deployment.

## Reference documentation

The app caps its buffered requests and responses below [Vercel function limits](https://vercel.com/docs/functions/limitations). The build follows [Prisma's Vercel generation guidance](https://www.prisma.io/docs/orm/prisma-client/deployment/serverless/deploy-to-vercel). See [Prisma 6 PostgreSQL TLS options](https://www.prisma.io/docs/orm/v6/overview/databases/postgresql) and [Auth.js deployment guidance](https://authjs.dev/getting-started/deployment) for the configuration assumptions.

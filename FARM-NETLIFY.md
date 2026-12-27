# Farm production cutover

The approved production branch is `backend/postgres-checks`. Leave Vercel and
`main` unchanged. Keep the Supabase source available and pause all writers until
the Neon copy and sign-in have been verified. The copy is a snapshot, with no
continuous replication.

1. On the Farm Windows PC run `node scripts/farm-neon.cjs --apply` from an
   interactive terminal. Use the production Neon direct compute owner password
   only at the masked prompt. Choose a separate, unique random 40–100 character
   password for farm_app using letters, digits, underscore or hyphen. Keep it
   in a password manager. Never use the Farm administrator password here.
2. The command uses the existing Windows-protected Farm source connection.
   It applies Prisma migrations to Neon, copies the 18 application tables
   including existing password hashes and audit events, verifies row contents,
   and creates the restricted runtime role. It refuses populated tables.
   A schema migration can remain if the data transaction fails. Check the
   destination before retrying. Never reset either provider to retry.
3. Configure the Farm project in Netlify before the first build. Restrict
   repository access to Farm. Only trusted production code may receive live
   credentials. Disable preview and branch builds before exposing any secrets
   to a public repository. Avoid untrusted builds even if the build script
   rejects previews. Never put credentials in source or NEXT_PUBLIC variables.
4. Set DATABASE_URL using the direct host pinned in lib/neon.ts, port 5432,
   database neondb, role farm_app and its URL-safe password. The exact query
   string is `schema=farm&sslmode=require&sslaccept=strict&connection_limit=2&connect_timeout=15`.
   Use AUTH_URL for the canonical HTTPS origin without a trailing slash and
   AUTH_SECRET for a new independent random secret of at least 32 random bytes.
   Set FARM_BACKUP_KEY only for encrypted exports. Preserve the separate key
   needed to read old archives. Existing sessions must sign in again.
5. Use the Next.js adapter and netlify.toml. Do not upload .next as a static
   site. Ensure the production branch is correct before linking and building.
   Verify anonymous record denial, administrator sign-in and dashboard access,
   then sign out and confirm requests are denied again. Do not insert sample
   records. If validation fails, keep writers paused and investigate before
   redirecting users. Once Neon accepts writes, reconcile changes before any
   switch back to the old source.

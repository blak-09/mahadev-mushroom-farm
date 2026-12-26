# Farm Management on Windows

Run these commands in the project folder with the existing dependencies, under the Windows account that will run the app. Keep the project free of local environment files. A current local Next.js production build is required. After changing the app, rebuild with `npm run build` before restarting. No deployment is needed.

## First connection

Only run `node scripts/farm-connect.cjs --setup` against the approved project after its 18 tables and migration history have been verified in the private farm schema. Check the project identifier on screen. Enter the database owner's password in the local prompt, then choose your own app username and a separate 16–128 character password. Confirm the new password. Never pass passwords as arguments.

The script creates the restricted farm_app login, grants access to named tables, and creates and audits the first Administrator in one transaction. It refuses to replace existing accounts. The app uses its existing credentials login backed by PostgreSQL. It does not create Supabase Auth users.

The first run checks anonymous denial, signs in through the local app, opens the workspace, verifies administrator access and signs out. Wait for the ready message. Use the app username and password on the login page.

## Later launches

Run `node scripts/farm-connect.cjs` and keep the terminal open. Visit [Farm Management](http://127.0.0.1:3000/). Stop with Ctrl+C. A later launch checks the login page and anonymous denial without needing your database owner's password.

Windows protects the generated runtime database password and session secret using DPAPI for the current account. The encrypted file lives under the project-specific folder in `%LOCALAPPDATA%\MahadevFarm`. Do not move it to the repository, share it or delete it. This is a local connection, independent of Vercel. Processes running as your Windows account can decrypt it.

If the first run stops after saving encrypted settings, keep the pending file. If the role and administrator were committed, retry the normal launch and verify sign-in yourself. If the transaction rolled back, retry with `--setup`. Do not rerun migrations or reset passwords to troubleshoot a busy port. Check the last completed step in `test-results/farm-connect.log`.

## Isolated regression test

With port 3000 free, use `node tests/local-postgres-check.cjs --login --limited` after building. It creates temporary localhost clusters only, exercises the restricted login and record flow, then removes its test clusters.

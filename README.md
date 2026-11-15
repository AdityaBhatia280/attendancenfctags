# Radicubs 7503 Attendance

PostgreSQL-backed attendance for one shared NFC URL. Members authenticate, then explicitly press **Check in** or **Check out**. Opening the URL never records attendance. Includes member history/corrections, administration, live presence, recurring calendar/RSVPs, goals, reports, CSV imports/exports, adjustments, immutable original/audit records, and a privacy-scoped room display.

## Windows / VS Code quick start

Sign-in accepts either email or a stable user ID (first name + last initial, with a number for duplicates). Your ID appears in Profile and the staff member roster. Saved login renews while you use the same browser, with a one-year inactivity default; browser cookie clearing, sign-out, revocation, or a different browser can still require sign-in. A live local clock appears on the login page and in the app header.

For online hosting, follow [Vercel + hosted PostgreSQL setup](docs/vercel-setup.md). QR attendance is already supported in Admin → Settings after the production URL is configured; QR and NFC use the same entry URL.

Requires Node.js **22.15+** and npm. The optional embedded PostgreSQL helper installs supported platform binaries from npm; it is real PostgreSQL, not an in-memory imitation. For production use a separately operated PostgreSQL server.

```powershell
npm ci
npm run configure
npm run db:local
```

Keep that terminal open. In another terminal in this directory:

```powershell
npm run db:migrate
npm run db:seed
npm run dev
```

Open **http://localhost:3000**. Generated fictional development credentials are in `.local/dev-access.txt`. Admin: `avery@radicubs.test`; staff: `morgan@radicubs.test`; member: `jamie@radicubs.test`. The password is generated locally, never a public default. The seed contains 25 fictional people and 8 weeks of history, positive/negative adjustments, correction states, cancelled/recurring meetings, cross-midnight attendance, archived/pending accounts, a stale session and confirmed live sessions. Running seed again skips existing fixtures. Never run it against production.

Stopping the local database helper with Ctrl+C preserves `.data/postgres`. Restart `npm run db:local` to reuse it. Never remove this directory to resolve a migration error.

## Configuration

`npm run configure` copies `.env.example` into ignored `.env` and generates a random persistent `SESSION_SECRET`. Existing `.env` is never overwritten.

| Variable | Meaning |
| --- | --- |
| DATABASE_URL | PostgreSQL connection string; local default uses 127.0.0.1:54329 |
| SESSION_SECRET | Random 40+ character secret; mandatory in production. Keep stable and backed up separately |
| APP_URL | Exact application origin for cookies/CSRF/invitations. HTTPS mandatory in production |
| PUBLIC_URL | Stable real HTTPS public origin for NFC/QR; blank until hosted |
| PORT | HTTP port, default 3000; put behind a TLS reverse proxy in production |
| NODE_ENV | development / production |
| LOCAL_DB_PASSWORD | Development PostgreSQL password; match DATABASE_URL |
| RECOVERY_CONTACT | Real owner-controlled support contact; mandatory in production for assisted account recovery |
| BOOTSTRAP_PASSWORD | One-time environment variable for first production admin bootstrap, 12+ characters |
| SEED_PASSWORD | Optional explicit fictional-development password; otherwise randomly generated |

## Commands

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run jobs
npm run db:backup -- backup .local/radicubs-backup.json
```

Tests create/drop a uniquely named disposable PostgreSQL database; the configured database user must have CREATEDB permission in development. Production runtime roles should not. Tests do not reset your development database. Run the database helper before tests. `npm test` includes domain, authorization, HTTP integration, concurrency and migration tests against real PostgreSQL. Browser inspection availability and executed checks are recorded in `docs/verification.md`.

Production startup after migrations/build:

```powershell
$env:NODE_ENV = 'production'
npm start
```

For a clean production database, create the first admin without seeding:

```powershell
$env:BOOTSTRAP_PASSWORD = Read-Host 'Temporary strong admin password'
npm run admin:create -- admin@your-controlled-domain.org First Last
Remove-Item Env:BOOTSTRAP_PASSWORD
```

The owner supplies the real address/name. The bootstrap refuses to run once an administrator exists. Add approved members and issue single-use invitations from Members. Deliver each invitation to its intended person via a trusted channel. The app does not claim to send email. Assisted password recovery uses admin-issued single-use recovery links after verifying the requester through the team’s established process.

## Handoff

- [Architecture / migration](docs/architecture.md)
- [API contracts](docs/api.md)
- [Metrics](docs/metrics.md)
- [Admin guide](docs/admin-guide.md)
- [Deployment / backups / restore](docs/deployment.md)
- [NFC sticker and phone setup](docs/nfc-sticker-setup.md)
- [Verification](docs/verification.md)
- [Implementation checklist](IMPLEMENTATION-CHECKLIST.md)

No official radical/wordmark files were supplied; the replaceable plain-text team label is used, with the specified colors and self-hosted Inter / Space Mono fonts. No wallet credentials were present or removed. If old Google service-account credentials exist elsewhere, keep them server-side/ignored; the owner may revoke unused keys later.

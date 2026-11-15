# Deployment, jobs and recovery

For the Vercel serverless option, use [the Vercel setup guide](vercel-setup.md). The always-running server/container instructions below remain supported as an alternative.

## Production prerequisites

Use Node 22.15+, an always-running server/container and PostgreSQL 16+ with btree_gist available. This repository includes a Dockerfile and Compose configuration. The local embedded PostgreSQL helper is development convenience only. Production can be a secured school/room server or a paid/free-tier host with an independently operated database. Hosting/database pricing is separate from NFC hardware and may change. No paid service is needed for local development or core functionality.

Configure DATABASE_URL, a generated SESSION_SECRET (40+ characters), NODE_ENV=production, exact HTTPS APP_URL, stable HTTPS PUBLIC_URL, PORT, and RECOVERY_CONTACT. Store secrets outside version control in the host’s secret manager or restricted environment. Do not print connection strings. Do not commit `.env`, `.data`, `.local`, dumps, service accounts, wallet keys or certificates. The application uses local password authentication, not an external OAuth provider. Administrator-issued single-use links provide account enrollment and assisted recovery. Publish the real recovery contact and verify requesters before generating recovery links. No email delivery is configured or claimed.

Put a maintained TLS reverse proxy (Caddy/nginx or host equivalent) in front of port 3000. Preserve Host and forwarded protocol; exactly one trusted proxy hop is configured. The backend should be reachable only from the trusted proxy. HTTPS activates Secure HttpOnly cookies; SameSite=Lax and CSRF/Origin checks apply. APP_URL must exactly match the browser origin. Do not expose the PostgreSQL port publicly. Use a private database network, TLS where appropriate, automated offsite backups and a restricted runtime DB role; use a separate migration/backup owner role.

Run `npm ci`, `npm run db:migrate`, `npm run build`. On a clean production database bootstrap the first admin using a strong owner-provided BOOTSTRAP_PASSWORD and `npm run admin:create -- email First Last`; clear the variable after use. Never seed production. Start with `npm start`; use a process manager/service with automatic restart. GET `/api/health` returns database connectivity without private configuration. Application errors log a stable operation/path/request ID, not passwords, token bodies or connection strings. Inspect health, error rates, stale queue size, database disk use and backup/restore status. Enforce dependency updates and run the tests before release.

### Docker

Copy `.env.example` into a private deployment environment and set real secrets/domains. Compose uses the same environment; change DATABASE_URL to `postgresql://radicubs:<password>@db:5432/radicubs` and set POSTGRES_PASSWORD separately. Run `docker compose up -d db`, then `docker compose run --rm app npm run db:migrate`, bootstrap, then `docker compose up -d app`. The image contains TypeScript operational scripts and runtime dependencies; do not mount public folders over database data. Add a TLS reverse proxy separately; the Compose example only binds HTTP to loopback. Use a host/domain and network configuration appropriate to the actual school/team environment.

## Scheduled jobs

Run `npm run jobs` every five minutes using the host scheduler (Windows Task Scheduler: program `npm.cmd`, arguments `run jobs`, working directory this repository; Linux cron/systemd timer or hosting scheduler). Configure the same protected environment as the app. One execution is a transaction and advisory lock; repeated executions deduplicate notifications. It flags stale sessions as review without inventing times, creates in-app reminders for Going RSVPs starting in the next hour, and removes expired rate-limit/auth sessions. UI visibility is irrelevant. The job does not email, push, auto-credit, auto-checkout or silently purge audit history.

## Backups and tested restore path

For standard production administration use PostgreSQL-native `pg_dump -Fc` and `pg_restore` from a matching/newer PostgreSQL client, retaining roles/configuration and SESSION_SECRET separately. Use protected credential files or environment variables, not passwords in command arguments. Restrict backup access, encrypt it at rest and store it outside public assets/source. An attendance CSV is not a database backup.

The supplied application-format backup is a second supported path for this schema:

```powershell
npm run db:backup -- backup .local/radicubs-backup.json
# Set DATABASE_URL to a NEW EMPTY target, not the live database.
npm run db:backup -- restore .local/radicubs-backup.json
```

Backup runs in one REPEATABLE READ read-only transaction and includes all application tables, account hashes, sessions, raw events, audit, settings, import identities and schema version metadata. Protect it as sensitive. Restore applies tracked migrations, verifies the exact schema version, refuses a nonempty target, inserts in dependency order, and restores audit/event sequences. Unknown/newer schema backups require the matching source release. PostgreSQL roles, extensions permissions, server configuration and SESSION_SECRET are outside this archive; retain these separately. Cross-version/unbounded database operations are the reason PostgreSQL-native backups remain the production recommendation.

Development restore verification creates a unique disposable database, restores a backup, compares table row counts and audit records, and drops only that named target. On an incident: stop writes, keep the current database intact, restore into a new target, verify login/records/totals/history/health, then switch DATABASE_URL and restart. Use the same retained application release/schema and SESSION_SECRET. Do not reset live tables or use a blind down migration.

## Privacy and retention

Ordinary member removal is archive/deactivation. RetentionDays is an administrative review policy, not automatic deletion. A privacy purge is deliberately not exposed as an ordinary UI action: obtain explicit owner approval, stop writes, verify a backup and retention/legal/school obligations, use a separately reviewed migration to anonymize member names/emails and account identifiers while preserving stable historical IDs, then account for personal information retained in append-only audit/original records and expiring backups. Because immutable evidence can itself contain personal data, do not claim a simple roster rename constitutes a full privacy purge. Decide the retention policy with the actual team/school before any such operation. No purge has been executed by this build.

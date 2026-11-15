# Verification record

Remembered-login follow-up: 34 tests pass, including case-insensitive user-ID sign-in, uniqueness/stability of generated IDs, password enforcement, and renewal of browser cookies plus PostgreSQL session expiry when another tab opens. Migration 003 adds usernames and upgrades the legacy login default without changing credentials, roles or attendance. The login page/header also display a live clock.

Vercel/QR follow-up: added a root Express function export, explicit Express preset, Node 22 requirement, generated CDN assets, and a small Vercel database connection cap. `npm run build:vercel` passes locally. The suite now includes Vercel-entry API authorization and the protected QR endpoint/public-URL prerequisite. No Vercel account/project or hosted database was provisioned or deployed; see vercel-setup.md for those steps. A regression check of the existing attendance features remains part of the suite.

Verified using the workspace's Windows environment and a real PostgreSQL 18 local cluster. No pre-existing attendance records or credentials were present. Generated fictional data lives in the ignored local development database. Tests create uniquely named disposable databases; they do not reset the development database.

## Executed checks

- `npm run db:migrate`: applied `001_initial.sql` and `002_original_guard.sql` successfully. Test migrations also apply to disposable empty PostgreSQL databases.
- `npm run db:seed`: populated 25 fictional members, multiple roles/subteams and eight weeks of varied history; repeat invocation preserves existing data.
- `npm test`: 30 passing tests across three files. Coverage includes actual PostgreSQL transactions, concurrent HTTP check-ins, idempotent replay after later state changes, stale checkout protection, GET safety, identity separation, CSRF/Origin checks, role/ownership enforcement, pending/inactive/revoked accounts, manual edits and conflicts, immutable audit/original data, void/restore/negative credit constraints (including bulk operations), single-use/expired invitations, self-review prevention, last-admin/open-session protection, DST/midnight clipping, zero-day averages, peak overlap, weekly recurrence/holiday exceptions, RSVP capacity/cancellation, goal date inputs and edits, transactional import decisions/duplicates, formula-safe exports, scoped display revocation, Vercel entry authorization and the QR fallback.
- Client network tests verify offline failures and uncertain/server-error retries do not fabricate a success receipt and retain the supplied request key.
- The backup test takes a real application-format database backup, restores it into a new empty disposable database, compares table counts and audit entries, and verifies a second restore refuses to overwrite the populated target. The backup file and disposable target are then removed. No live database is replaced.
- `npm run typecheck`: passes.
- `npm run lint`: passes.
- `npm run build`: produces the Vite frontend and bundled Express server. Fonts are self-hosted. Vendor code is divided into React, charts and date-library chunks.
- `npm audit`: zero reported vulnerabilities after updating dependencies and overriding the lint tool's affected transitive minimatch dependency to 11.0.8. This is a point-in-time registry audit, not a claim that the application has had an independent security audit.
- `npm run jobs`: ran successfully against the development database; no checkout or hours were fabricated.
- Production-mode smoke server: verified `/api/health`, `/`, `/tap/room`, `/admin`, `/calendar` and `/display`, plus production CSP headers. The temporary smoke process was stopped. This was a local HTTP inspection of the production build, not a real HTTPS deployment or phone test.

## Browser and hardware limits

The browser access host was unavailable. A native Windows Chrome fallback was attempted; its safety mechanism could not determine the current browser URL confidently and stopped Computer Use. No browser screenshots, successful browser login, interactive mobile/desktop/calendar/display inspection, or visual finish-gate result is claimed. No alternate UI automation was used to evade that check.

Before production, inspect member attendance/history at 320, 390 and 768 pixels; staff tables/dashboard at 1024 and 1440; calendar month/week/day/agenda; keyboard focus and modal dismissal; display privacy and reconnect; and the printed entrance sign with its real configured QR. Exercise an actual offline/uncertain submission on a phone. The automated client tests cover error semantics but cannot substitute for a browser/network/hardware check.

Docker is not installed here, so container startup is documented but unexecuted. No real production domain/database/auth accounts/support contact were supplied, and official brand art was absent. No production QR/sign was generated for a placeholder host. The app uses a replaceable plain-text team label. Actual iPhone and Android NFC/tag opening must be tested by the owner after deployment.

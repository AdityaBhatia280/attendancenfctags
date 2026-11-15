# Radicubs implementation checklist

No pre-existing application, database configuration, migrations, credentials or official art was present. Only the specification and installed skill were present. New schema is additive and never resets a database. Plain-text branding is intentional until the official radical/wordmark is supplied.

- [x] PostgreSQL schema, migrations, bootstrap and deterministic fictional development fixtures
- [x] Persistent authentication, invitations, assisted recovery, CSRF, revocation and role enforcement
- [x] Explicit idempotent attendance, database concurrency/overlap constraints and stale review
- [x] Member home, history, requests, preferences and calendar
- [x] Member/staff lifecycle, transactional roster import and historical attendance import
- [x] Staff corrections, void/restore, adjustments, audit and correction review
- [x] Local-time weekly recurrence, holidays/cancellations, RSVPs, goals, in-app notifications and jobs
- [x] Polling presence, privacy-scoped display credentials and optional expiring room code
- [x] Filtered metrics, preceding-period comparison, daily/weekly charts, staff/opt-in leaderboards, CSV and ICS
- [x] Settings, configured-production-URL QR generation and print-friendly entrance sign
- [x] Automated domain/authorization/HTTP tests, real-PostgreSQL migrations/concurrency, backup/restore, typecheck, lint and production build
- [x] Production-mode HTTP smoke check: health, five app routes and CSP
- [x] Architecture, API, metrics, admin, NFC, deployment, backup and restore documentation
- [ ] Browser visual and interactive end-to-end inspection: browser host unavailable; Windows fallback stopped at its URL policy check
- [ ] Configure and verify a real public HTTPS deployment; generate and print that host's final tag QR/sign
- [ ] Supply official radical/wordmark assets and verify their placement
- [ ] Physical iPhone/Android NFC test, network interruption test and actual room-computer setup

Implemented choices: future recurring time patterns are changed by cancelling future occurrences and creating a replacement series. Required/late policy is recorded, but there are no automatic absence labels, penalties, or payroll features. Email/web push, wallet passes, native apps and PWA caching are not required or simulated. Deactivation is archival; privacy purge is an explicitly reviewed operator process described in deployment.md, not ordinary Remove member. The supplied Docker deployment is documented but was not executed because Docker is absent on this machine.

Verification evidence and the browser limitation are recorded in [docs/verification.md](docs/verification.md). Do not describe the unchecked operational items as completed deployment or hardware tests.

External prerequisites: real production HTTPS domain and PostgreSQL hosting; official brand assets; owner-created production accounts and recovery contact; physical iPhone/Android and NFC tag testing. Production QR/sign must remain unavailable until a real public HTTPS URL is configured.

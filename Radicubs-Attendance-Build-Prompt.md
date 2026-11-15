# Radicubs Attendance — complete single-tag build specification

## Instructions to the coding agent

Implement this specification in the existing attendance repository. This is an instruction to build and verify the application, not merely propose a plan. Inspect the repository, README, package scripts, migrations, and applicable AGENTS.md first. Reuse working code and the current stack. Preserve existing attendance records, accounts, audit history, and unrelated work. Do not rebuild from scratch just because a new architecture seems appealing.

Make routine choices yourself. Work in coherent increments until all required features are implemented, tested, and documented. Track progress in an implementation checklist. Report genuine external blockers precisely while continuing independent work. Never label a feature complete if it is only a mockup, placeholder, or simulated integration.

## 1. Product and scope

Build a complete attendance and team-hours application for FRC Radicubs 7503. The new primary entry method is **one shared NFC sticker at the room entrance containing a website URL**. Every member scans the same sticker with their own phone. The website identifies the member through their authenticated account, never through an assumed phone identifier or the sticker.

The system must support:

- Self-service mobile check-in and check-out.
- Persistent member login, with secure expiration and revocation.
- Reliable hours calculation and attendance history.
- Member onboarding and approved account access.
- Admin management of members, sessions, hour adjustments, schedules, staff, and settings.
- Corrections, deletions/voids, approvals, and immutable audit history.
- A calendar, live occupancy, reports, statistics, leaderboards, goals, and exports.
- A simple kiosk/display mode for the room computer.
- Real database persistence, authentication, authorization, deployment instructions, and meaningful tests.

Do not require wallet passes, Apple Developer membership, Google Wallet API, NFC reader hardware, paid NFC services, or a native app. Existing wallet integrations may remain disabled behind a feature flag, but remove them from the primary onboarding and attendance flow. Do not delete existing credential files, expose their contents, or revoke external keys automatically. Document that unused Google service-account keys can later be revoked by the owner.

This is attendance and credited team time, not payroll, invoicing, employee surveillance, or an access-control/door-unlocking system. Avoid unrelated enterprise scope.

## 2. Actual phone experience

### First visit

1. Member scans the single NFC sticker, which contains a short stable HTTPS URL such as `https://attendance.example.org/tap/room`.
2. On supported phones the operating system offers to open the URL; iPhone may require a notification tap. Do not promise silent background attendance or identical behavior on every device.
3. If not signed in, show sign-in or invitation redemption. Preserve a safe internal return URL to the attendance screen.
4. Link the account to its approved member record. Never allow someone to select any existing member and claim their identity without verification.
5. After login, show their name, current status, and the correct attendance action.
6. Member presses **Check in**. Show a server-confirmed receipt.

### Returning arrival

Scan sticker → open link → saved session identifies member → large Check in button → success.

### Departure

Scan the **same sticker and same URL** → website sees an open session → large Check out button → success with duration and updated totals.

The app fills the name, member ID, timestamp, subteam, and current meeting automatically. Members do not retype their names or choose arrival/departure from a confusing list. Display “Signed in as [name]” and a small Switch account link so shared/wrong-browser accounts are recoverable.

Use explicit check-in and check-out operations. Never toggle attendance simply because a URL was opened, refreshed, prefetched, scanned twice, or restored from browser history. GET requests must not change attendance. A user action submits an authenticated POST with CSRF protection and an idempotency key.

### Persistent login

Use the existing maintained authentication system. Offer a documented persistent-session duration (default 30 days, configurable within safe limits), with secure HttpOnly cookies, HTTPS, and server-side session revocation. Explain re-login only when needed. Do not promise a permanent login. NFC links can open a different browser than an installed PWA; document that browser sessions may differ. The normal browser flow must work without installing a PWA.

### Success receipt

Show member name, action, authoritative local timestamp, meeting if any, current status, completed session duration for checkout, and a brief confirmation. Show completed total today separately from live elapsed time. Refreshing this receipt must not submit another action.

## 3. Design system — existing Radicubs brand kit

Use the attached Radicubs kit and existing official assets. Exact colors:

| Token | Value | Use |
| --- | --- | --- |
| Dark primary | #101215 | App background |
| Dark secondary | #1b1d23 | Cards and navigation |
| Dark tertiary | #2c303a | Borders and layered surfaces |
| Radicubs green | #5ddb27 | Primary actions and highlights |
| Light primary | #ffffff | Main text |
| Light secondary | #d3d3d3 | Supporting text |
| Light tertiary | #a9a9a9 | Muted text |

Space Mono for headings, prominent numbers, and highlighted text; Inter for body text, tables, and inputs. Use sensible fallbacks and respect font loading failures. Green buttons should use dark text when needed for contrast.

Use the official radical mark for compact app branding. Preserve its aspect ratio and padding: roughly a square 1.5 times the radical height. Use the custom wordmark only at readable large sizes. Do not recreate it in an ordinary font. If assets are missing, use a replaceable plain-text team label and document the needed assets.

Flat, clear, polished interface. No gradients, glows, glass effects, decorative shadows, unrelated accent palettes, or gratuitous animation. Communicate warning/error states using text and icons, not color alone. Comfortable touch targets, legible numbers, visible focus, semantic controls, keyboard support, reduced motion, accessible form errors. Mobile first for members; desktop/tablet optimized for admin. No marketing homepage is needed.

## 4. Architecture and migration

Reuse the repository’s stack, existing PostgreSQL persistence, auth, and attendance service. If parts are missing, choose straightforward maintained tools compatible with the project. TypeScript, server-side validation, SQL constraints, migrations, and transaction-safe mutations are expected. Do not use localStorage as the authoritative database or identity store.

Separate domain services from route handlers and UI: authentication, attendance, corrections, reporting, calendar, settings, and audit. All attendance sources must use the same domain rules. Publish typed request/response contracts or an equivalent documented interface.

Migrate existing data with additive/backfill migrations where possible. Inspect existing source enums and session models before extending them. Never reset the database to solve migration problems. Before a material migration, document backup and rollback procedures. Seed only development/test databases with fictional people.

Centralize configuration. Include `.env.example` without secrets, migration scripts, development scripts, and a production startup guide. Keep unrelated wallet secrets server-side and ignored by Git. No paid service should be necessary for basic local operation.

## 5. Authentication, enrollment, and roles

### Enrollment

Admins create or import approved members and issue expiring, single-use invitation links. Members redeem invitations and establish their account using the existing auth method. Bind account identity to the intended member server-side. Never auto-link a user to a member based on an unverified email claim. Use verified provider email or an appropriate confirmation/invitation workflow.

If supporting self-registration, create a pending account requiring approval; pending users cannot log attendance. Prevent duplicate accounts for a member. Provide useful duplicate resolution for admins without merging history silently. Account recovery must not depend on paid email being configured for local development. Any local recovery/email preview must be development-only and visibly labeled; production requires a real supported recovery path.

### Permissions

| Role | Access |
| --- | --- |
| Member | Own status, history, goals, calendar, and correction requests |
| Staff/mentor | Team attendance, reports, manual attendance, and correction review |
| Admin | Members, staff roles, schedules, goals, settings, void/restore, and all operational management |
| Display device | Only explicitly allowed minimal occupancy/display data |

Enforce roles and ownership server-side for every route, export, subscription, and mutation. UI hiding is not authorization. Prevent disabling or demoting the last active administrator. Deactivation revokes sessions and prevents future self-service attendance. Member removal normally means archive/deactivate, preserving history. A separate documented privacy purge may anonymize personal information according to an explicit retention policy; do not hard-delete history through ordinary Remove member.

## 6. Mobile member screens

### `/tap/room` — fast attendance

- Team logo and name, clear member identity.
- Current state: Not checked in / Checked in since [time] / Needs review.
- One primary context-correct Check in or Check out button.
- Local current date and timezone.
- Current eligible meeting, selected automatically when unambiguous.
- Optional work category/note that never blocks a normal scan unless configured.
- Today’s completed hours, live elapsed time separately, week and season totals.
- Last action confirmation, history link, account switching, help.
- Clear handling of expired sessions, pending/inactive accounts, offline state, database errors, and repeated submissions.

If meetings overlap, present a small selector rather than guessing. Allow unscheduled work if enabled (default enabled); do not require a calendar event to log valid attendance. Do not keep a camera or NFC scan sheet open: the operating system reads the sticker and opens the URL.

### `/me` — member home

Current attendance, progress toward assigned hours goal, upcoming meetings, recent sessions, unresolved requests, and links to history/calendar. Open sessions display a live timer that rehydrates from authoritative timestamps after refresh. Animating a client timer does not persist extra hours.

### `/me/history`

Day/week/month/custom filters; check-in/out, duration, category, meeting, credited status, and correction indicators. Detail view includes original recorded values and relevant approved corrections, excluding private staff-only notes. Members can request an edit or missing session, supply proposed times and a reason, and track pending/approved/rejected status. They cannot approve their own requests or directly add credited hours.

### `/me/profile`

Show name, verified account identity, subteams, role, season, preferences, and sign-out controls. Members may edit permitted display preferences, not authoritative roles, approval, or credited hours. Provide a sign-out-other-sessions option if the auth library supports it.

## 7. Admin dashboard and live presence

### `/admin`

Useful default date is Today in America/Chicago. Cards: currently present, unique attendees today, completed hours today, live elapsed hours separately, week-to-date unique attendees, review queue count. Show recent activity, checked-in roster with arrival times, long-running sessions, upcoming meetings, and quick links.

Filters: date range, member, subteam, season, meeting, and category. Cards and charts must apply filters consistently or label independent scopes clearly. Support persistent shareable filter URLs that do not leak private data to unauthenticated users.

### `/admin/presence`

List currently open eligible sessions, names, subteams, arrival times, elapsed duration, and meeting. Update using SSE or practical polling; pause/reconnect gracefully and show last refreshed time. Provide member search and an audited manual checkout action. Stale sessions should be marked as uncertain, not presented as reliable live occupancy.

### `/display`

Optional room-monitor view: team branding, local clock, active meeting, present count, and upcoming schedule. Hide full names, emails, and private records by default. A separately scoped revocable display credential may enable first name and last initial according to an admin setting. Never require or embed an unrestricted admin session to run the display.

## 8. Member and staff management

`/admin/members`: add, edit, search, filter, archive, reactivate, bulk assign subteams, and invite. Fields: member ID, first/last name, optional preferred name, verified email linkage, member type (student/mentor), graduation year optional, subteam memberships, active status, joined date, season participation, goals. Avoid collecting unnecessary sensitive information.

Profile detail: attendance history, credited totals, live session, correction requests, adjustments, goals, invitation/account state, and audit trail. Support safe removal from a subteam without losing historic reporting context. Record subteam attribution on attendance or explicitly document a policy so moving someone between subteams does not silently rewrite historical subteam hours.

CSV roster import: downloadable template, preview, field validation, duplicate detection, explicit update/create decisions, per-row error report, and transactional batches. Never overwrite roles or deactivate users just because they were absent from an import. Staff access management must be separate from ordinary roster editing.

## 9. Attendance administration and hour editing

`/admin/attendance`: searchable, paginated table with member, date, check-in, checkout, elapsed duration, credited duration, meeting, category, source, status, and last correction. Support custom ranges and bulk selection for reviewed actions.

Required actions:

- Manually check a member in/out, supplying a reason.
- Add a historical session with start/end times and reason.
- Edit a session’s times, member attribution only through controlled correction, meeting/category, and approved credit.
- Resolve missing check-outs using a reviewed actual timestamp.
- Void/remove a mistaken session from counted hours with confirmation and reason.
- Restore a voided session with validation and reason.
- Add/subtract a standalone credited-time adjustment when actual timestamps should remain intact.
- Review member correction/missing-time requests, approve or reject with a response.
- View before/after values, actor, timestamp, source, and reason for every change.

Keep raw events and audit history append-only. “Remove hours” should not silently destroy evidence. A voided record remains visible to authorized staff and is excluded from normal totals. Negative credit adjustments are allowed only with a reason and policy constraints; prevent unintentionally negative member/period credited totals or surface an explicit admin override policy.

Use optimistic concurrency for staff edits: refuse to overwrite a record that changed since it was opened. Show a conflict and reload option. Bulk operations validate per record and report actual success/failure; no blanket fake-success toast.

## 10. Attendance domain rules — mandatory

1. Server establishes self-service timestamps; reject client attempts to assign themselves historical/future hours.
2. At most one non-voided open session per member, enforced with a database constraint or equivalent transaction-safe strategy.
3. Explicit check-in is valid only while out; explicit checkout requires the expected open session ID/version.
4. Every mutation has an idempotency key scoped appropriately. A retry returns its original result, even if the member’s later state has changed.
5. Repeated taps, double clicks, multiple tabs, stale pages, browser back, and network retries cannot create extra sessions or check someone back in accidentally.
6. Stale checkout request must never close a newer replacement session.
7. Use transactions and locking/constraints for races. Button disabling is only a UX aid.
8. Opening/scanning the shared URL never changes attendance.
9. Store instants in UTC; use IANA America/Chicago for default display/report boundaries. Handle daylight saving ambiguity explicitly for manually entered local times.
10. Permit valid cross-midnight sessions. Split contributions at report boundaries without splitting the underlying session unnecessarily.
11. Checkout cannot precede check-in. Detect overlaps for manual edits, restores, imports, and request approval. Reject overlaps by default.
12. Maximum unattended duration defaults to a configurable 12 hours. Flag stale open sessions for review; never fabricate an automatic midnight checkout.
13. Returning with a stale session leads to a clear review path. Staff can resolve it and optionally record the new arrival from the preserved attempt. Do not award the stale interval as confirmed hours.
14. Completed attendance totals exclude open, pending, voided, and unresolved invalid sessions. Label provisional/live totals separately.
15. Round only at presentation/export where specified; store precise durations and avoid summing individually rounded values.
16. “Clock time” and “credited time” are distinct. Approved adjustments change credited totals without falsifying original timestamps.
17. Member deactivation with an open session requires an explicit resolution policy, not silent deletion.
18. All mutations record actor, source, request ID, and receipt outcome without secret data.
19. Use authoritative member/subteam identity, never submitted name fields.
20. Rate-limit repeated attendance requests while allowing legitimate network retries.

Internet failure: show “Not recorded — reconnect and try again.” Never display success until the server commits. Preserve a pending request ID for safe retries when commit status is uncertain. A PWA service worker must not cache private API responses or silently replay stale attendance toggles. Historical missing attendance can be requested and reviewed later.

## 11. Calendar, meetings, and planned attendance

`/calendar` and `/admin/calendar`: month, week, day, and accessible agenda views. Show actual attendance separately from scheduled meetings and RSVPs.

Admins create one-off or recurring meetings with title, start/end, room, subteams/audience, capacity optional, category, notes, required/optional flag, and timezone. Support weekly patterns, recurrence end dates, cancellations, holidays, and edits to one occurrence or future occurrences. Bound recurrence expansion for performance. Recurrence follows local wall-clock time across daylight saving changes.

Members can RSVP Going / Maybe / Not going and optionally select a planned arrival/departure window. Plans do not create attendance or credited hours. Display expected versus actual turnout, and occupancy by hour/day. Only calculate absent/late/early departure if an explicit required audience and timing policy exists. Optional open work sessions must not label the entire roster absent.

Calendar detail: eligible audience, schedule, RSVPs, actual attendees, attendance timeline, overlap with unscheduled work, and notes. Private staff notes stay restricted. Provide read-only calendar export with revocable token and documented privacy scope; a downloadable ICS export is an acceptable initial implementation.

## 12. Reports, statistics, and leaderboards

`/admin/reports` with working filters and drill-downs:

- Completed recorded hours and approved credited hours by member, subteam, meeting, category, and season.
- Today, week, month, season, and custom date ranges.
- Daily/weekly attendance trends, unique participants, session counts, median and mean visit duration.
- Busiest weekday by average unique attendees per included calendar day of that weekday; include zero-attendance days and show sample size.
- Busiest individual date by unique attendees and separately by person-hours.
- Peak simultaneous occupancy via interval overlap, not maximum check-in count or summed visits.
- Day/hour heatmap of actual presence, with metric and timezone labeled.
- Most active members by credited hours, meeting attendance, and active days, with tie handling.
- Subteam distribution and comparison to a preceding equal-length range with explicit denominator and zero-baseline handling.
- Goals: progress, hours remaining, eligible date range, deadline, and configurable thresholds.
- Missed checkout/review rate and correction queue aging.
- RSVP versus actual turnout for scheduled meetings.

Define each metric in a small help tooltip or metrics document. Person-hours are summed durations; unique attendance is distinct members; visits are session records. Do not confuse them. Historical occupancy excludes standalone credit adjustments and uncertain open intervals; today’s live occupancy has a clear as-of time.

Intersect sessions with requested half-open time ranges [start, end). Apply local day/week boundaries converted to UTC. Allocate cross-midnight time to the correct dates. Week start is configurable, default Monday. Attendance goals use credited hours, with adjustments included once on their explicit effective date. Report historical subteams according to the documented attribution policy.

Leaderboards are staff-only by default. Admin may enable a member-facing, opt-in or anonymized view; never expose roster rankings publicly by accident. Allow goals by person/subteam/season and display progress without punitive language. No manufactured predictions or invented statistics.

## 13. Exports, imports, and records

CSV exports for filtered attendance, member totals, adjustment ledger, meetings/turnout, and roster (authorized roles only). Use streamed/paginated exports for large datasets. Include timezone, filter period, generated time, column definitions, and statuses either in appropriate export metadata or a companion explanation. Escape spreadsheet formula injection and quote correctly.

Permit anonymized exports using stable member codes instead of names/emails. Do not call an export anonymized if identifying free-text notes remain. Import historical attendance via validated preview with timezone selection, overlap checks, dry run, and repeat-import protection.

Provide backup/restore documentation and a tested development restore procedure. An ordinary application CSV is not a full database backup. Restrict backup access and do not put dumps in public assets or source control.

## 14. Settings and administration

Team identity/branding; timezone/week start; current season and season dates; member subteams; session review threshold; login duration within auth constraints; unscheduled work policy; hour-credit rules; RSVP and late policies; goals; leaderboard visibility; display privacy; export permissions; onboarding method; retention settings; notifications preferences; and basic application health.

Maintain one shared tag URL. Settings must show the exact deployed URL, a copy button, and a downloadable QR code encoding **the identical URL** for fallback. Stable routing means redeploying the app should not require rewriting the tag. Use a controlled production domain and redirect if the app host changes. Never use localhost or a laptop-only address as the final tag URL.

Basic notifications should work in-app: correction status, upcoming meeting changes, review queue items, and optional missed-checkout reminders. External email or web push may be optional integrations, disabled clearly when absent. Do not claim emails were sent without a working delivery service. Scheduled jobs must have documented execution and idempotency, not rely on someone keeping a browser tab open.

## 15. Static-tag security boundary

The tag stores a shared URL, not a personal credential or secret. It cannot prove physical presence, read a phone serial number, or distinguish a real scan from a bookmarked link. NFC and QR entry are indistinguishable once the same URL is opened; label the source “member self-service” or “shared entry link,” not “verified NFC scan.”

Do not use a permanent URL token as proof of being in the room. Keep default flow simple and honestly labeled. Provide an optional stricter mode: require a short-lived rotating room code displayed on the room computer, with server-side expiration/rate limits, after login. This adds friction and only proves knowledge of the code, not perfect location. Keep it disabled by default. Do not silently introduce geolocation tracking, IP-based identity, or device fingerprinting. If a school network restriction is added later, explicitly document its limitations.

Public tag URL contains no member name/email or admin secrets. Return-to paths must be allowlisted internal routes. Validate input, enforce CSRF defenses, protect against injection/XSS, rate-limit login/invites, and redact secrets from logs. No browser-exposed database credentials, service-account keys, or unrestricted display tokens.

## 16. Suggested data model

Adapt existing entities rather than duplicating them:

- User/AuthAccount/AuthSession: verified identity, role, member link, revocation.
- Member: stable identity, lifecycle, profile, membership type.
- Subteam and MemberSubteam with effective dates or attendance attribution snapshots.
- Invitation: hashed token, intended member, expiration, redemption audit.
- Season, Goal, GoalAssignment.
- MeetingSeries, MeetingOccurrence, cancellation/recurrence exceptions.
- RSVP and optional planned attendance interval.
- AttendanceSession: member, start/end UTC, source, meeting, subteam snapshot, category, status, version.
- AttendanceEvent: append-only request/action/outcome and authoritative timestamps.
- HourAdjustment: signed seconds, member, effective date, season/category allocation, approval/void state, reason.
- CorrectionRequest: proposed changes, justification, reviewer decision, versions.
- AuditEntry: actor, operation, target, before/after, reason, time.
- Notification and delivery/read state.
- TeamSettings and scoped display credentials.
- IdempotencyRecord and import batch/row identities.

Use appropriate indexes for member/date/status/meeting, unique account/member mappings, session integrity constraints, foreign keys, and efficient reporting. Avoid storing derived totals as mutable truth unless recomputation and invalidation are implemented and tested.

## 17. API contract expectations

Use existing route conventions; equivalent endpoints are acceptable:

- GET own current status, history, totals, calendar, and profile.
- POST check-in with idempotency key, optional meeting/category.
- POST check-out with expected open-session ID/version and idempotency key.
- POST own correction/missing-time request.
- Admin member CRUD/archive/reactivate and invitation management.
- Admin attendance create/correct/void/restore and manual check-in/out.
- Admin adjustment create/void and request approve/reject.
- Admin meetings/recurrence/RSVP reporting and goals/settings management.
- Filtered reports and authenticated CSV exports.
- Scoped presence/status updates and display payload.

Validate inputs and return stable error codes for unauthenticated, forbidden, inactive/pending member, already in/out, stale session, conflicting edit, invalid range, overlapping session, idempotency conflict, and temporary service failure. Friendly UI maps codes to useful recovery actions. Do not leak another member’s details in errors.

## 18. Development data and quality

Seed around 25 fictional members, multiple staff roles, several subteams, 8 weeks of varied history, empty days, recurring and cancelled meetings, RSVP differences, a cross-midnight session, a stale open session, approved/rejected/pending requests, voided/restored records, positive/negative adjustments, and disabled/pending users. Keep seed data deterministic and development-only.

Use proper empty, loading, error, conflict, and permission states. Buttons must perform actual actions. Modal forms need clear labels and cancellation behavior. Long tables paginate; charts have readable axes, units, tooltips, and a text/table equivalent. A page reload must preserve committed state from the database.

## 19. Testing and acceptance

Write meaningful automated tests for the domain and authorization, then a small end-to-end suite. Required scenarios:

1. Same shared URL serves two logged-in members without mixing identities.
2. Login returns a member to the attendance page without logging attendance until confirmation.
3. Opening, refreshing, prefetching, and restoring GET pages never mutate sessions.
4. Check-in, elapsed display, checkout, and exact duration survive reload.
5. Double submission/network retry produces exactly one result.
6. Concurrent tabs cannot create multiple open sessions.
7. Old checkout request cannot close a new session.
8. Members cannot read/edit others’ records, approve requests, or export roster data.
9. Pending/inactive accounts cannot self-check in; revoked auth sessions stop working.
10. Manual edits require a reason and preserve audit, with conflict detection.
11. Void/restore changes totals correctly; adjustments are counted exactly once.
12. Range clipping, midnight, daylight saving, week boundaries, and empty periods calculate correctly.
13. Occupancy peaks, weekday averages, and unique participants use their documented definitions.
14. Recurrence exceptions, holidays, and overlapping meetings work.
15. Invitations expire and cannot be replayed or used for another member.
16. Imports preview errors and prevent duplicate historical sessions.
17. Exports honor permissions/filters and neutralize spreadsheet formulas.
18. Offline and uncertain-submit states never falsely report success.
19. Display mode reveals only permitted fields.
20. Last-admin protection and deactivation-with-open-session behavior work.

Run existing tests, type checking, lint, migrations on a disposable test database, and production build. Inspect mobile member pages, desktop admin, calendar, and kiosk/display in a browser where available. Report checks actually executed, failures, and external prerequisites; never imply a physical NFC test happened without hardware.

## 20. Deployment and sticker setup documentation

Create clear instructions for Windows/VS Code local development and production HTTPS deployment. Members need a reachable server; if hosted on the room computer it must remain running with a properly secured reachable endpoint. A sleeping laptop or localhost URL will not serve everyone’s phones. Explain hosting/database costs separately from the absence of NFC subscriptions. Reuse existing deployment if present.

Document:

1. Database environment configuration, migrations, first-admin bootstrap without public default passwords, backups, and startup.
2. Production auth provider/credentials and session cookie/domain configuration.
3. Deployment URL, health check, logging, scheduled jobs, and restore process.
4. Get one writable NDEF-compatible NTAG213/215/216 tag with adequate URL capacity; if directly attached to metal, choose an on-metal/ferrite-backed version.
5. Using a phone NFC writing tool, encode the short deployed HTTPS URL as an NDEF URI record. Do not encode member information.
6. Test actual tag opening on an iPhone and NFC-capable Android; device behavior varies. Do not permanently lock the tag before testing. Explain irreversible write-locking if the owner later chooses it.
7. Place the tag at the entrance with “Tap here to check in / out,” and print the fallback QR generated by the application.
8. Test first-time login and repeat visits using the same browser, plus checkout, network failure, wrong account, and forgotten checkout.

Provide a printable entrance sign as a simple print-friendly page using existing brand assets and the correct production URL/QR. Avoid generating a QR for a placeholder domain and presenting it as ready for use.

## 21. Required handoff files

- README: exact setup/run/migrate/seed/test/build commands and environment variables.
- docs/architecture.md: existing architecture and final domain boundaries.
- docs/metrics.md: formulas, range semantics, subteam attribution, credited versus recorded time.
- docs/nfc-sticker-setup.md: single-tag setup, phone behavior, limitations, QR fallback.
- docs/admin-guide.md: enrollment, corrections, void/restore, adjustments, goals, calendar, exports.
- docs/deployment.md: hosting, auth, HTTPS, jobs, backup/restore, operational checks.
- .env.example, migrations, seed script, and automated tests.
- An implementation checklist showing completed items and concrete blockers.

## 22. Execution priority and completion

Implement in this order, continuing through the complete scope:

1. Inspect and preserve the existing app; document migration plan.
2. Ship the real authenticated single-tag mobile attendance flow and concurrency-safe service.
3. Complete member/staff lifecycle, manual corrections, hour adjustments, review queue, audit.
4. Add calendar, recurring meetings, RSVPs, goals, live presence, and display.
5. Implement correct reports, charts, leaderboards, imports/exports, notifications, and settings.
6. Verify all important interactions, tests, mobile/desktop layouts, and deployment documentation.
7. Prepare the stable tag URL, QR fallback, and entrance sign after real host configuration.

The final handoff must say what works, how to run it, which migrations were added, what checks passed, and what requires actual credentials/deployment/physical-phone testing. Do not stop after a plan or a collection of attractive screens. The result must be a working attendance system backed by the real database.

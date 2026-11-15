# HTTP contracts

All API paths begin `/api`. Responses are JSON except authenticated CSV/ICS/QR downloads. Mutations use POST with `Content-Type: application/json`, the session cookie, `x-csrf-token` from GET `/bootstrap`, and a UUID `idempotency-key`. Authentication login/redeem/logout and display connection use CSRF but do not use domain replay receipts. Invite redemption is single-use in a row-locked transaction. A successful mutation returns only after COMMIT.

Errors are `{error:{code,message}}`. Codes include `UNAUTHENTICATED`, `FORBIDDEN`, `INACTIVE_MEMBER`, `ALREADY_IN`, `ALREADY_OUT`, `STALE_SESSION`, `CONFLICT`, `OVERLAP`, `INVALID_RANGE`, `DST_AMBIGUOUS`, `IDEMPOTENCY_CONFLICT`, `ROOM_CODE_REQUIRED`, `RATE_LIMITED`, `NEGATIVE_TOTAL`, `LAST_ADMIN`, `OPEN_SESSION`, `DUPLICATE`, `VALIDATION`, and `SERVICE_UNAVAILABLE`. Validation is performed server-side with Zod and domain checks, with PostgreSQL constraints as the final boundary. Never replace a pending request ID after a network/5xx uncertainty; retry it with identical input. A committed retry returns the original result.

| Endpoint | Access / input |
| --- | --- |
| GET `/bootstrap` | CSRF, current identity, non-secret team policy |
| POST `/auth/login` | identifier (email or user ID), password, allowlisted returnTo; legacy email field also supported; rotates session and establishes renewable saved login |
| POST `/auth/redeem` | single-use invitation/recovery token, password (12+ chars) |
| POST `/auth/logout`, `/auth/revoke` | current / all sessions |
| GET `/me`, `/history`, `/sessions/:id` | own records; staff may read team records |
| POST `/attendance/check-in` | optional meetingId/category/note/roomCode; staff may supply memberId and reason |
| POST `/attendance/check-out` | sessionId, version, optional roomCode; staff may supply memberId and reason |
| POST `/corrections` | own sessionId (optional), proposed startAt/endAt/category, reason |
| POST `/me/preferences` | compact / leaderboardOptIn booleans only |
| GET `/dashboard`, `/presence`, `/reports`, `/audit`, `/corrections`, `/adjustments` | staff |
| GET `/members`, `/members/:id` | staff, detailed member record/history/goal/audit context |
| POST `/members`, `/members/:id` | admin; memberCode, firstName, lastName, preferredName, email, kind, graduationYear, subteams, season, active, approval, reason; version for edit |
| POST `/members/actions/bulk-subteams` | admin; ids, subteams, reason; historical snapshots unchanged |
| POST `/members/:id/invite` | admin; purpose invite/recovery, reason; private one-use link returned, no email sent |
| POST `/staff/:id/role` | admin; role, reason; :id is account ID, revokes sessions, last-admin protection |
| POST `/admin/attendance` | staff; historical memberId/startAt/endAt/category/meetingId/creditedSeconds/reason |
| POST `/admin/attendance/:id` | staff correction; version required; admin alone may action void/restore |
| POST `/admin/attendance/actions/bulk` | admin; up to 100 items, each expected version/action/start/end/reason; per-item result |
| POST `/adjustments`, `/adjustments/:id/void` | staff create signed seconds/memberId/effectiveAt/season/category/reason; admin void with version/reason |
| POST `/corrections/:id/review` | staff, cannot approve own; decision approved/rejected and response |
| GET `/calendar`, `/calendar.ics` | authenticated eligible-audience meetings; ICS contains no attendee names/RSVPs |
| POST `/meetings` | admin; startAt/endAt, title, timezone, optional weekdays[1..7]/until/holidays, room/audience/capacity/category/notes/required/reason |
| POST `/meetings/:id` | admin; version/reason, occurrence edit or future cancellation/title/notes. New future timing pattern uses cancellation + new series |
| POST `/meetings/:id/rsvp` | eligible account; going/maybe/not_going, optional plannedStart/plannedEnd |
| GET/POST `/goals` | own/eligible goals read; admin creates person/subteam/every-member assignments |
| GET/POST `/settings` | admin, optimistic version, full validated policy value, reason |
| GET/POST `/display/credentials`, POST `/:id/revoke` | admin; scoped display issuance/revocation |
| POST `/display/connect`, GET `/display` | display credential exchange into HttpOnly session; minimal public counts and schedule, names only with credential + policy |
| POST `/display/room-code` | admin or credentialed display; expires after 90 seconds |
| GET `/tag/qr` | admin; available only for a configured public HTTPS origin |
| POST `/imports/preview`, `/imports/commit` | admin; CSV, kind, timezone; commit additionally digest, per-row create/update/skip decisions, reason |
| GET `/imports/template` | admin, kind roster/attendance |
| GET `/exports/:kind` | staff: attendance/totals/adjustments/meetings; roster admin-only |

History and reports accept inclusive local dates `from`, `to`; memberId, subteam, season, meetingId, category filters. History paginates with `page` (30 records). Audit uses 50 records per page. Export `anonymous=true` replaces identities with stable member codes and removes identifying free text; such codes are pseudonymous within a team and should still be treated as private. No export is public. All private API responses use `Cache-Control: no-store`.

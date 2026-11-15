# Administrator guide

Members can sign in with email or their generated user ID, such as `adityab`; both use their existing password. The member roster and Profile show each ID. Duplicate name combinations get a numeric suffix, and roster renames do not change IDs. Remembered login renews on authenticated use, so members normally open the shared entry link and press Check in/out without typing credentials again. The default inactivity window is one year, adjustable up to 400 days. Keep the production domain and SESSION_SECRET stable across deployments.

## Enrollment and account access

Create an approved member in Members with a unique stable member ID, names, optional approved email, student/mentor type, optional graduation year, subteams, season and approval state. Issue an invitation only after verifying the person belongs on the roster. The 48-hour link is bound to that member and cannot be redeemed twice or applied to another identity. Copy it to a trusted direct delivery channel; no email is sent. The member sets a 12+ character password and signs in. Pending users cannot self-record attendance. Duplicate IDs/emails/accounts are rejected; resolve the roster/account explicitly without merging history.

Use Recovery for an existing account after independently verifying the requester. Its one-use link resets only the intended account and revokes existing sessions. Roles are changed using the separate Role action, never roster import. Staff can review attendance and record manual attendance; only admins manage roles/settings, archive members, import rosters, or void/restore records. Changing a role revokes login sessions. The last active admin cannot be archived or demoted.

Archive using Edit → clear Active member → provide reason. Resolve or explicitly void open sessions first. Archiving preserves attendance, goals, corrections and audit; reactivation uses the same member ID and records. No ordinary hard delete is provided. Subteam bulk assignment affects future snapshots only. Linked account email changes are blocked in ordinary roster editing/import; do not silently reassign identities.

## Recording and reviewing time

Members use `/tap/room` from the same sticker when arriving and leaving. Opening it does nothing until an authenticated action commits. A receipt shows the member, action, time, timezone and duration. Check-in/out are explicit; retries cannot toggle into a new arrival. Member history shows recorded and credited time separately. Forgotten attendance is requested using actual proposed times and a reason.

Presence polls every 15 seconds while visible and reconnects on focus/network return. Stale sessions (12 hours default) are uncertain and excluded from confirmed count and completed totals. Use Resolve session with a reviewed actual checkout, never an invented midnight boundary. Use Manual check-in for current arrivals; use Add session for historical intervals. The latter requires actual past start/end, member, category and reason. Optional meeting association is supported by the API; members automatically get the current eligible meeting, with a selector if multiple overlap.

Attendance records support detail/original change history, edits, void and restore. Changes require reasons and expected versions. On a conflict, close/reload the changed record and review the new values. Do not force a stale form through. Overlapping sessions are rejected, including restored ones. Cross-midnight work is valid. Ambiguous/missing DST local times require an explicit offset (for example `2026-11-01T01:30-05:00`). Use the same format for correction/import times.

Voiding excludes a record from hours without deleting evidence; restoration validates overlaps again. Bulk selected void/restore reports real per-record errors. Standalone signed adjustments preserve timestamps; use them for approved credited work when changing the clock interval would be false. Effective date and season allocate the credit. Negative season credit is rejected; voiding attendance that supports an existing negative adjustment is also rejected. Void the invalid adjustment first or correct the underlying records.

Review queue contains pending/approved/rejected member proposals. Approvals use the original session version, validated interval and audit trail. No one can review their own request. A decision creates an in-app notification for that member. Audit history includes actor, before/after, reason, source, request ID and timestamp; original records/events remain append-only.

## Meetings, goals and reports

Create one-off meetings or weekly patterns with ISO weekday numbers (Monday 1 through Sunday 7), an end date up to one year away, and holiday dates to skip. Recurrence preserves local wall-clock time over DST. Cancel/reinstate an individual occurrence, or cancel this and future occurrences. To replace a future timing pattern, cancel future occurrences and create a new series; earlier occurrences and attendance are retained. Overlapping meetings are allowed; members choose an eligible one. Audience subteams and optional capacity are enforced when RSVPing. Plans never create attendance. ICS downloads are authenticated, read-only, audience-scoped and omit participant identities.

Assign goals to one member, a subteam, or all members using target hours, season, start, exclusive deadline and progress threshold. All-member assignments show personal progress to each member. Calendar turnout compares actual attendance and Going RSVPs. Required/optional flags and grace settings document policy; the app does not automatically penalize absent/late/early members.

Reports have date/category/subteam filters and accept member/meeting/season filter URLs. The exact metric definitions are in metrics.md. Open/live time is never presented as completed credit. Weekday averages include empty dates; peak occupancy counts simultaneous intervals. Exports retain scope and protect spreadsheet formulas. Member-code exports omit names, emails and identifying notes; codes remain private team data, not guaranteed irreversible anonymity. Roster exports require admin access.

## Imports and operations

Download a template, upload/paste CSV, select timezone, validate, inspect every row, choose create/update/skip for each, then commit with a reason. The preview digest must still match at commit. All selected rows commit as a transaction or none do. Duplicate member/email rows, invalid times, overlaps and repeated historical imports are rejected. A roster import never grants roles or deactivates absent people. Use semicolons for multiple subteams.

Settings controls timezone/week start/season/subteams, stale threshold, login duration, unscheduled work, display names, opt-in leaderboard, room code and retention-review policy. Changes require a reason and version. External email/web push are clearly disabled. Run the documented job every five minutes for review flags/reminders; these never rely on a browser remaining open.

Use scoped display credentials in a separate browser/profile on the room computer. They expire after 30 days and can be revoked. They grant no roster, audit or admin access. Names remain hidden unless explicitly enabled; public display shows only count/schedule. Optional room codes expire in 90 seconds and are rate-limited; they prove knowledge of the code only.

import { AppError, audit, lockMember, settings, type DB } from "./db.js";
import { reason, hashToken, type Identity } from "./security.js";
import { instant } from "./time.js";

export async function recordAttendance(
  db: DB,
  actor: Identity,
  operation: "check-in" | "check-out",
  input: any,
  key: string,
) {
  const memberId =
    actor.role === "member"
      ? actor.member_id
      : input.memberId || actor.member_id;
  if (
    actor.role === "member" &&
    input.memberId &&
    input.memberId !== actor.member_id
  )
    throw new AppError(
      "FORBIDDEN",
      "You may only record your own attendance.",
      403,
    );
  for (const field of [
    "start_at",
    "end_at",
    "startAt",
    "endAt",
    "timestamp",
    "creditedSeconds",
  ])
    if (input[field] !== undefined)
      throw new AppError(
        "FORBIDDEN",
        "Self-service times are assigned by the server.",
        403,
      );
  const member = await lockMember(db, memberId);
  if (!member.active || member.approval !== "approved")
    throw new AppError(
      "INACTIVE_MEMBER",
      "This member is inactive or awaiting approval.",
      403,
    );
  const cfg = (await settings(db)).value;
  const manual = memberId !== actor.member_id;
  const why = manual ? reason(input.reason) : "Member self-service";
  if (cfg.roomCodeRequired && !manual) {
    const code = (
      await db.query("SELECT * FROM room_codes WHERE id=1 AND expires_at>now()")
    ).rows[0];
    if (!code || code.code_hash !== hashToken(String(input.roomCode || "")))
      throw new AppError(
        "ROOM_CODE_REQUIRED",
        "Enter the current code shown on the room display.",
      );
  }
  const open = (
    await db.query(
      "SELECT * FROM attendance WHERE member_id=$1 AND end_at IS NULL AND state<>'void' FOR UPDATE",
      [memberId],
    )
  ).rows[0];
  const now = new Date().toISOString();
  let session;
  if (operation === "check-in") {
    if (open)
      throw new AppError(
        "ALREADY_IN",
        "An attendance session is already open. Reload your status.",
        409,
      );
    let meetingId = input.meetingId || null;
    const eligible = (
      await db.query(
        "SELECT * FROM meetings WHERE cancelled=false AND start_at<=now() AND end_at>now() AND (cardinality(subteams)=0 OR subteams && $1::text[])",
        [member.subteams],
      )
    ).rows;
    if (meetingId && !eligible.some((m) => m.id === meetingId))
      throw new AppError(
        "INVALID_MEETING",
        "Choose an eligible current meeting.",
      );
    if (!meetingId && eligible.length === 1) meetingId = eligible[0].id;
    if (!meetingId && eligible.length > 1)
      throw new AppError(
        "MEETING_REQUIRED",
        "Choose which overlapping meeting you are attending.",
      );
    if (!meetingId && !cfg.allowUnscheduled)
      throw new AppError(
        "UNSCHEDULED_DISABLED",
        "Check-in is available only during an eligible meeting.",
      );
    const original = { member_id: memberId, start_at: now, end_at: null };
    session = (
      await db.query(
        `INSERT INTO attendance(member_id,start_at,source,meeting_id,category,note,subteams,season,original) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [
          memberId,
          now,
          manual ? "staff manual" : "member self-service",
          meetingId,
          String(input.category || "Team work").slice(0, 100),
          String(input.note || "").slice(0, 2000),
          member.subteams,
          member.season,
          original,
        ],
      )
    ).rows[0];
  } else {
    if (!open)
      throw new AppError(
        "ALREADY_OUT",
        "No open session. Reload your status.",
        409,
      );
    if (input.sessionId !== open.id || Number(input.version) !== open.version)
      throw new AppError(
        "CONFLICT",
        "This session changed. Reload before checking out.",
        409,
      );
    if (
      open.state === "review" ||
      Date.now() - +new Date(open.start_at) > cfg.reviewHours * 3600000
    )
      throw new AppError(
        "STALE_SESSION",
        "This session needs staff review. Request a corrected checkout time; no unconfirmed hours have been credited.",
        409,
      );
    session = (
      await db.query(
        "UPDATE attendance SET end_at=$1,version=version+1,updated_at=now() WHERE id=$2 RETURNING *",
        [now, open.id],
      )
    ).rows[0];
  }
  const receipt = {
    session,
    action: operation,
    memberName:
      member.preferred_name || `${member.first_name} ${member.last_name}`,
    at: now,
    seconds: session.end_at
      ? (+new Date(session.end_at) - +new Date(session.start_at)) / 1000
      : null,
  };
  await audit(
    db,
    actor.id,
    operation,
    session.id,
    open || null,
    session,
    why,
    key,
    manual ? "staff manual" : "member self-service",
  );
  await db.query(
    "INSERT INTO attendance_events(actor_id,member_id,action,request_id,outcome) VALUES($1,$2,$3,$4,$5)",
    [actor.id, memberId, operation, key, receipt],
  );
  return receipt;
}

export async function correctSession(
  db: DB,
  actor: Identity,
  id: string | null,
  input: any,
  key: string,
) {
  const why = reason(input.reason);
  let before: any = null;
  if (id) {
    before = (await db.query("SELECT * FROM attendance WHERE id=$1", [id]))
      .rows[0];
    if (!before) throw new AppError("NOT_FOUND", "Session not found.", 404);
  }
  const memberId = input.memberId || before?.member_id;
  for (const mid of [
    ...new Set([before?.member_id, memberId].filter(Boolean)),
  ].sort() as string[])
    await lockMember(db, mid);
  const member = await lockMember(db, memberId);
  if (before) {
    before = (
      await db.query("SELECT * FROM attendance WHERE id=$1 FOR UPDATE", [id])
    ).rows[0];
    if (Number(input.version) !== before.version)
      throw new AppError(
        "CONFLICT",
        "The session changed. Reload the record and review your correction.",
        409,
      );
  }
  const cfg = (await settings(db)).value;
  const start = instant(
    input.startAt ?? before?.start_at?.toISOString(),
    cfg.timezone,
  );
  const end =
    input.endAt === null
      ? null
      : instant(input.endAt ?? before?.end_at?.toISOString(), cfg.timezone);
  if (!end && input.action !== "void")
    throw new AppError(
      "INVALID_RANGE",
      "Historical corrections require a reviewed checkout time. Use manual check-in for current attendance.",
    );
  if (end && (end <= start || +new Date(end) > Date.now()))
    throw new AppError(
      "INVALID_RANGE",
      "Checkout must follow check-in and cannot be in the future.",
    );
  if (+new Date(start) > Date.now())
    throw new AppError("INVALID_RANGE", "Check-in cannot be in the future.");
  const state =
    input.action === "void"
      ? "void"
      : input.action === "restore"
        ? "active"
        : before?.state === "void"
          ? "void"
          : "active";
  const credit =
    input.creditedSeconds === undefined
      ? (before?.credited_seconds ?? null)
      : input.creditedSeconds;
  if (
    credit !== null &&
    (!Number.isFinite(Number(credit)) ||
      Number(credit) < 0 ||
      Number(credit) > 366 * 24 * 3600)
  )
    throw new AppError(
      "INVALID_CREDIT",
      "Credit must be between 0 and one year in seconds.",
    );
  let after;
  if (before) {
    after = (
      await db.query(
        `UPDATE attendance SET member_id=$1,start_at=$2,end_at=$3,meeting_id=$4,category=$5,state=$6,credited_seconds=$7,version=version+1,updated_at=now(),subteams=$8,season=$9 WHERE id=$10 RETURNING *`,
        [
          memberId,
          start,
          end,
          input.meetingId === undefined
            ? before.meeting_id
            : input.meetingId || null,
          String(input.category ?? before.category).slice(0, 100),
          state,
          credit,
          memberId === before.member_id ? before.subteams : member.subteams,
          memberId === before.member_id ? before.season : member.season,
          id,
        ],
      )
    ).rows[0];
  } else {
    after = (
      await db.query(
        `INSERT INTO attendance(member_id,start_at,end_at,source,meeting_id,category,subteams,season,original,credited_seconds) VALUES($1,$2,$3,'staff historical',$4,$5,$6,$7,$8,$9) RETURNING *`,
        [
          memberId,
          start,
          end,
          input.meetingId || null,
          input.category || "Team work",
          member.subteams,
          member.season,
          { member_id: memberId, start_at: start, end_at: end },
          credit,
        ],
      )
    ).rows[0];
  }
  await audit(
    db,
    actor.id,
    input.action || "correct-session",
    after.id,
    before,
    after,
    why,
    key,
  );
  await db.query(
    "INSERT INTO attendance_events(actor_id,member_id,action,request_id,outcome) VALUES($1,$2,$3,$4,$5)",
    [
      actor.id,
      memberId,
      input.action || "correction",
      key,
      { sessionId: after.id, version: after.version },
    ],
  );
  return after;
}

export async function adjustment(
  db: DB,
  actor: Identity,
  input: any,
  key: string,
) {
  const member = await lockMember(db, input.memberId);
  const why = reason(input.reason);
  const seconds = Number(input.seconds);
  if (
    !Number.isFinite(seconds) ||
    seconds === 0 ||
    Math.abs(seconds) > 366 * 24 * 3600
  )
    throw new AppError(
      "INVALID_CREDIT",
      "Enter a nonzero adjustment of at most one year.",
    );
  const cfg = (await settings(db)).value;
  const date = instant(input.effectiveAt, cfg.timezone);
  const season = input.season || member.season;
  const total = (
    await db.query(
      `SELECT COALESCE((SELECT sum(COALESCE(credited_seconds,extract(epoch FROM(end_at-start_at)))) FROM attendance WHERE member_id=$1 AND season=$2 AND state='active' AND end_at IS NOT NULL),0)+COALESCE((SELECT sum(seconds) FROM adjustments WHERE member_id=$1 AND season=$2 AND NOT voided),0) AS n`,
      [member.id, season],
    )
  ).rows[0].n;
  if (Number(total) + seconds < 0)
    throw new AppError(
      "NEGATIVE_TOTAL",
      "This adjustment would make the member’s season credit negative.",
    );
  const row = (
    await db.query(
      "INSERT INTO adjustments(member_id,seconds,effective_at,reason,season,category,subteams,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [
        member.id,
        seconds,
        date,
        why,
        season,
        input.category || "Team work",
        member.subteams,
        actor.id,
      ],
    )
  ).rows[0];
  await audit(db, actor.id, "add-adjustment", row.id, null, row, why, key);
  return row;
}

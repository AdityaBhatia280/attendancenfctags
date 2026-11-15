import { pool, transaction, settings } from "../server/db.js";
export async function jobs() {
  return transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(7503003)");
    const reminders = (await settings(db)).value.notifications;
    const updated = await db.query(
      `UPDATE attendance SET state='review',version=version+1,updated_at=now() WHERE state='active' AND end_at IS NULL AND start_at<now()-((SELECT (value->>'reviewHours')::numeric FROM settings WHERE id=1)*interval '1 hour') RETURNING id,member_id`,
    );
    for (const row of updated.rows) {
      if (reminders)
        await db.query(
          "INSERT INTO notifications(member_id,title,body,dedupe) VALUES($1,'Checkout needs review','Your open attendance session needs a reviewed checkout time. Request a correction from your history.',$2) ON CONFLICT DO NOTHING",
          [row.member_id, `stale:${row.id}`],
        );
      await db.query(
        "INSERT INTO attendance_events(member_id,action,request_id,outcome) VALUES($1,'flag-stale',$2,$3)",
        [
          row.member_id,
          `job:${row.id}`,
          { sessionId: row.id, state: "review" },
        ],
      );
    }
    if (reminders)
      await db.query(
        `INSERT INTO notifications(member_id,title,body,dedupe) SELECT r.member_id,'Upcoming meeting',m.title||' starts within an hour.','meeting-reminder:'||m.id||':'||r.member_id FROM rsvps r JOIN meetings m ON m.id=r.meeting_id WHERE r.response='going' AND NOT m.cancelled AND m.start_at>now() AND m.start_at<=now()+interval '1 hour' ON CONFLICT DO NOTHING`,
      );
    await db.query("DELETE FROM rate_limits WHERE expires_at<now()");
    await db.query("DELETE FROM auth_sessions WHERE expire<now()");
    return { staleFlagged: updated.rowCount };
  });
}
if (process.argv[1]?.endsWith("jobs.ts")) {
  console.log(await jobs());
  await pool.end();
}

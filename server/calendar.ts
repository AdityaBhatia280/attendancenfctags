import { DateTime } from "luxon";
import { AppError, audit, type DB } from "./db.js";
import { instant } from "./time.js";
import { reason, type Identity } from "./security.js";
export function expandWeekly(input: any) {
  if (
    input.weekdays &&
    (!Array.isArray(input.weekdays) ||
      input.weekdays.some(
        (n: unknown) => !Number.isInteger(n) || Number(n) < 1 || Number(n) > 7,
      ))
  )
    throw new AppError(
      "VALIDATION",
      "Repeat weekdays must be ISO numbers 1 through 7.",
    );
  const zone = input.timezone || "America/Chicago";
  const first = DateTime.fromISO(input.startAt, { zone });
  const finish = DateTime.fromISO(input.endAt, { zone });
  const until = DateTime.fromISO(input.until || first.toISODate(), {
    zone,
  }).endOf("day");
  if (
    !first.isValid ||
    !finish.isValid ||
    !until.isValid ||
    finish <= first ||
    until < first ||
    until.diff(first, "days").days > 366
  )
    throw new AppError(
      "INVALID_RANGE",
      "Meetings must end after they start; recurrence is limited to one year.",
    );
  if (!input.until)
    return [
      { start: instant(input.startAt, zone), end: instant(input.endAt, zone) },
    ];
  const weekdays = input.weekdays?.length ? input.weekdays : [first.weekday];
  const durationDays = finish
    .startOf("day")
    .diff(first.startOf("day"), "days").days;
  const out = [];
  let cursor = first.startOf("day");
  while (cursor <= until) {
    if (
      weekdays.includes(cursor.weekday) &&
      !input.holidays?.includes(cursor.toISODate())
    ) {
      const start = cursor.set({
        hour: first.hour,
        minute: first.minute,
        second: first.second,
        millisecond: first.millisecond,
      });
      const end = cursor.plus({ days: durationDays }).set({
        hour: finish.hour,
        minute: finish.minute,
        second: finish.second,
        millisecond: finish.millisecond,
      });
      if (start >= first) {
        if (
          start.getPossibleOffsets().length > 1 ||
          end.getPossibleOffsets().length > 1 ||
          start.hour !== first.hour ||
          end.hour !== finish.hour
        )
          throw new AppError(
            "DST_AMBIGUOUS",
            "A recurrence crosses an ambiguous or missing local time. Create that occurrence with an explicit offset.",
          );
        out.push({
          start: instant(start.toISO()!, zone),
          end: instant(end.toISO()!, zone),
        });
      }
    }
    cursor = cursor.plus({ days: 1 });
  }
  if (!out.length)
    throw new AppError(
      "INVALID_RANGE",
      "No occurrences match the chosen weekdays and dates.",
    );
  return out;
}
export async function createMeetings(
  db: DB,
  actor: Identity,
  input: any,
  key: string,
) {
  if (typeof input.title !== "string" || !input.title.trim())
    throw new AppError("VALIDATION", "Meeting title is required.");
  const why = reason(input.reason);
  const occurrences = expandWeekly(input);
  let series = null;
  if (input.until) {
    series = (
      await db.query(
        "INSERT INTO meeting_series(title,timezone,weekdays,local_start,local_end,until_date,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",
        [
          input.title,
          input.timezone || "America/Chicago",
          input.weekdays || [],
          input.startAt,
          input.endAt,
          input.until,
          actor.id,
        ],
      )
    ).rows[0].id;
  }
  const rows = [];
  for (const o of occurrences) {
    rows.push(
      (
        await db.query(
          `INSERT INTO meetings(series_id,title,start_at,end_at,timezone,room,subteams,capacity,category,notes,required) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
          [
            series,
            input.title,
            o.start,
            o.end,
            input.timezone || "America/Chicago",
            input.room || "Robotics room",
            input.subteams || [],
            input.capacity || null,
            input.category || "Team work",
            input.notes || "",
            !!input.required,
          ],
        )
      ).rows[0],
    );
  }
  await audit(
    db,
    actor.id,
    "create-meetings",
    series || rows[0]?.id,
    null,
    rows,
    why,
    key,
  );
  return rows;
}

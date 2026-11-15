import { DateTime } from "luxon";
import { AppError } from "./db.js";
export const ZONE = "America/Chicago";
export function instant(value: unknown, zone = ZONE): string {
  if (typeof value !== "string")
    throw new AppError("INVALID_TIME", "Provide a date and time.");
  const explicit = /([zZ]|[+-]\d\d:\d\d)$/.test(value);
  const d = DateTime.fromISO(value, { zone, setZone: explicit });
  if (!d.isValid)
    throw new AppError("INVALID_TIME", "Invalid date, time, or timezone.");
  if (
    !explicit &&
    ((/^\d{4}-\d{2}-\d{2}$/.test(value)
      ? d.toISODate()
      : d.toFormat("yyyy-MM-dd'T'HH:mm")) !== value.slice(0, 16) ||
      d.getPossibleOffsets().length > 1)
  )
    throw new AppError(
      "DST_AMBIGUOUS",
      "This local time is missing or ambiguous due to daylight saving. Include an explicit UTC offset, such as -05:00 or -06:00.",
    );
  return d.toUTC().toISO()!;
}
export function range(from: unknown, to: unknown, zone = ZONE, weekStart = 1) {
  const now = DateTime.now().setZone(zone);
  const start = from
    ? DateTime.fromISO(String(from), { zone })
    : now.minus({ days: (now.weekday - weekStart + 7) % 7 }).startOf("day");
  const end = to
    ? DateTime.fromISO(String(to), { zone }).plus({ days: 1 }).startOf("day")
    : now.plus({ days: 1 }).startOf("day");
  if (
    !start.isValid ||
    !end.isValid ||
    end <= start ||
    end.diff(start, "days").days > 740
  )
    throw new AppError(
      "INVALID_RANGE",
      "Choose an inclusive date range of up to 740 days.",
    );
  return { start: start.toUTC().toISO()!, end: end.toUTC().toISO()!, zone };
}
export function clippedSeconds(
  start: string | Date,
  end: string | Date,
  from: string,
  to: string,
) {
  return Math.max(
    0,
    (Math.min(+new Date(end), +new Date(to)) -
      Math.max(+new Date(start), +new Date(from))) /
      1000,
  );
}

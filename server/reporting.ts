import { DateTime } from "luxon";
import { pool, settings } from "./db.js";
import { clippedSeconds, range } from "./time.js";

export type Filters = {
  from?: string;
  to?: string;
  memberId?: string;
  subteam?: string;
  season?: string;
  meetingId?: string;
  category?: string;
};
export async function report(filters: Filters, forceMember?: string) {
  const cfg = (await settings()).value;
  const period = range(filters.from, filters.to, cfg.timezone, cfg.weekStart);
  const values: any[] = [period.start, period.end];
  let where =
    "a.state='active' AND a.end_at IS NOT NULL AND a.start_at<$2 AND a.end_at>$1";
  for (const [field, col] of [
    ["memberId", "member_id"],
    ["season", "season"],
    ["meetingId", "meeting_id"],
    ["category", "category"],
  ] as const) {
    const val =
      field === "memberId" ? forceMember || filters[field] : filters[field];
    if (val) {
      values.push(val);
      where += ` AND a.${col}=$${values.length}`;
    }
  }
  if (filters.subteam) {
    values.push(filters.subteam);
    where += ` AND $${values.length}=ANY(a.subteams)`;
  }
  const sessions = (
    await pool.query(
      `SELECT a.*,m.first_name,m.last_name,m.preferred_name,m.member_code,mt.title AS meeting_title FROM attendance a JOIN members m ON m.id=a.member_id LEFT JOIN meetings mt ON mt.id=a.meeting_id WHERE ${where} ORDER BY a.start_at`,
      values,
    )
  ).rows;
  const av: any[] = [period.start, period.end];
  let aw = "a.effective_at>=$1 AND a.effective_at<$2 AND NOT a.voided";
  for (const [field, col] of [
    ["memberId", "member_id"],
    ["season", "season"],
    ["category", "category"],
  ] as const) {
    const val =
      field === "memberId" ? forceMember || filters[field] : filters[field];
    if (val) {
      av.push(val);
      aw += ` AND a.${col}=$${av.length}`;
    }
  }
  if (filters.subteam) {
    av.push(filters.subteam);
    aw += ` AND $${av.length}=ANY(a.subteams)`;
  }
  if (filters.meetingId) aw += " AND false";
  const adjustments = (
    await pool.query(
      `SELECT a.*,m.first_name,m.last_name,m.preferred_name,m.member_code FROM adjustments a JOIN members m ON m.id=a.member_id WHERE ${aw}`,
      av,
    )
  ).rows;
  return {
    ...computeMetrics(
      sessions,
      adjustments,
      period.start,
      period.end,
      cfg.timezone,
      cfg.weekStart,
    ),
    period,
    filters,
    sessions,
    adjustments,
  };
}
export function computeMetrics(
  sessions: any[],
  adjustments: any[],
  from: string,
  to: string,
  zone: string,
  weekStart = 1,
) {
  const days = new Map<
    string,
    {
      date: string;
      hours: number;
      creditedHours: number;
      members: Set<string>;
      visits: number;
    }
  >();
  let day = DateTime.fromISO(from).setZone(zone).startOf("day");
  const end = DateTime.fromISO(to).setZone(zone);
  while (day < end) {
    days.set(day.toISODate()!, {
      date: day.toISODate()!,
      hours: 0,
      creditedHours: 0,
      members: new Set(),
      visits: 0,
    });
    day = day.plus({ days: 1 });
  }
  const byMember = new Map<string, any>(),
    bySubteam = new Map<string, number>(),
    byCategory = new Map<string, number>(),
    byMeeting = new Map<string, number>();
  const events: { at: number; delta: number }[] = [];
  const durations: number[] = [];
  const heatmap = Array.from({ length: 7 }, () => Array(24).fill(0));
  let recorded = 0,
    credited = 0;
  for (const s of sessions) {
    const seconds = clippedSeconds(s.start_at, s.end_at, from, to);
    if (!seconds) continue;
    const full = (+new Date(s.end_at) - +new Date(s.start_at)) / 1000;
    const credit =
      seconds *
      (s.credited_seconds === null || s.credited_seconds === undefined
        ? 1
        : Number(s.credited_seconds) / full);
    recorded += seconds;
    credited += credit;
    durations.push(seconds);
    const member = byMember.get(s.member_id) || {
      id: s.member_id,
      name: s.preferred_name || `${s.first_name} ${s.last_name}`,
      code: s.member_code,
      seconds: 0,
      recordedSeconds: 0,
      visits: 0,
      days: new Set<string>(),
      meetings: new Set<string>(),
    };
    member.seconds += credit;
    member.recordedSeconds += seconds;
    member.visits++;
    if (s.meeting_id) member.meetings.add(s.meeting_id);
    byMember.set(s.member_id, member);
    const groups = s.subteams.length ? s.subteams : ["Unassigned"];
    for (const t of groups)
      bySubteam.set(t, (bySubteam.get(t) || 0) + credit / groups.length);
    byCategory.set(s.category, (byCategory.get(s.category) || 0) + credit);
    byMeeting.set(
      s.meeting_title || "Unscheduled",
      (byMeeting.get(s.meeting_title || "Unscheduled") || 0) + credit,
    );
    const lo = Math.max(+new Date(s.start_at), +new Date(from)),
      hi = Math.min(+new Date(s.end_at), +new Date(to));
    events.push({ at: lo, delta: 1 }, { at: hi, delta: -1 });
    let cursor = DateTime.fromMillis(lo, { zone });
    while (cursor.toMillis() < hi) {
      const next = Math.min(
        cursor.plus({ days: 1 }).startOf("day").toMillis(),
        hi,
      );
      const d = days.get(cursor.toISODate()!);
      if (d) {
        d.hours += (next - cursor.toMillis()) / 3600000;
        d.creditedHours +=
          (((next - cursor.toMillis()) / 1000) * (credit / seconds)) / 3600;
        d.members.add(s.member_id);
        d.visits++;
        member.days.add(d.date);
      }
      cursor = DateTime.fromMillis(next, { zone });
    }
    cursor = DateTime.fromMillis(lo, { zone });
    while (cursor.toMillis() < hi) {
      const next = Math.min(
        cursor.plus({ hours: 1 }).startOf("hour").toMillis(),
        hi,
      );
      heatmap[cursor.weekday - 1][cursor.hour] +=
        (next - cursor.toMillis()) / 3600000;
      cursor = DateTime.fromMillis(next, { zone });
    }
  }
  for (const a of adjustments) {
    const n = Number(a.seconds);
    credited += n;
    const m = byMember.get(a.member_id) || {
      id: a.member_id,
      name:
        a.preferred_name ||
        [a.first_name, a.last_name].filter(Boolean).join(" ") ||
        "Member with adjusted credit",
      code: a.member_code || a.member_id.slice(0, 8),
      seconds: 0,
      recordedSeconds: 0,
      visits: 0,
      days: new Set(),
      meetings: new Set(),
    };
    m.seconds += n;
    byMember.set(a.member_id, m);
    const d = days.get(
      DateTime.fromJSDate(new Date(a.effective_at), { zone }).toISODate()!,
    );
    if (d) d.creditedHours += n / 3600;
    const groups = a.subteams.length ? a.subteams : ["Unassigned"];
    for (const t of groups)
      bySubteam.set(t, (bySubteam.get(t) || 0) + n / groups.length);
    byCategory.set(a.category, (byCategory.get(a.category) || 0) + n);
  }
  let current = 0,
    peak = 0;
  events
    .sort((a, b) => a.at - b.at || a.delta - b.delta)
    .forEach((e) => {
      current += e.delta;
      peak = Math.max(peak, current);
    });
  const daily = [...days.values()].map((d) => ({
    ...d,
    unique: d.members.size,
    members: undefined,
  }));
  const weeklyMap = new Map<
    string,
    { date: string; hours: number; creditedHours: number; members: Set<string> }
  >();
  for (const entry of days.values()) {
    const d = DateTime.fromISO(entry.date, { zone });
    const key = d.minus({ days: (d.weekday - weekStart + 7) % 7 }).toISODate()!;
    const w = weeklyMap.get(key) || {
      date: key,
      hours: 0,
      creditedHours: 0,
      members: new Set<string>(),
    };
    w.hours += entry.hours;
    w.creditedHours += entry.creditedHours;
    for (const m of entry.members) w.members.add(m);
    weeklyMap.set(key, w);
  }
  const weekly = [...weeklyMap.values()].map((w) => ({
    ...w,
    unique: w.members.size,
    members: undefined,
  }));
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const d = daily.filter(
      (d) => DateTime.fromISO(d.date, { zone }).weekday === i + 1,
    );
    return {
      day: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i],
      sampleSize: d.length,
      average: d.length ? d.reduce((n, d) => n + d.unique, 0) / d.length : 0,
    };
  });
  durations.sort((a, b) => a - b);
  const n = durations.length;
  const leaderboard = [...byMember.values()]
    .sort((a, b) => b.seconds - a.seconds)
    .map((m, i, all) => ({
      ...m,
      rank: all.findIndex((x) => x.seconds === m.seconds) + 1,
      activeDays: m.days.size,
      meetingCount: m.meetings.size,
      days: undefined,
      meetings: undefined,
    }));
  return {
    recordedSeconds: recorded,
    creditedSeconds: credited,
    uniqueParticipants: new Set(sessions.map((s) => s.member_id)).size,
    sessionCount: sessions.length,
    peakOccupancy: peak,
    meanSeconds: n ? recorded / n : 0,
    medianSeconds: n
      ? (durations[Math.floor((n - 1) / 2)] +
          durations[Math.ceil((n - 1) / 2)]) /
        2
      : 0,
    daily,
    weekly,
    weekdays,
    heatmap,
    leaderboard,
    subteams: [...bySubteam].map(([name, seconds]) => ({
      name,
      hours: seconds / 3600,
    })),
    categories: [...byCategory].map(([name, seconds]) => ({
      name,
      hours: seconds / 3600,
    })),
    meetings: [...byMeeting].map(([name, seconds]) => ({
      name,
      hours: seconds / 3600,
    })),
    busiestDate: [...daily].sort((a, b) => b.unique - a.unique)[0] || null,
    busiestHoursDate: [...daily].sort((a, b) => b.hours - a.hours)[0] || null,
  };
}
export async function presence() {
  const cfg = (await settings()).value;
  const rows = (
    await pool.query(
      `SELECT a.*,m.first_name,m.last_name,m.preferred_name,m.member_code,m.active,mt.title AS meeting_title FROM attendance a JOIN members m ON m.id=a.member_id LEFT JOIN meetings mt ON mt.id=a.meeting_id WHERE a.end_at IS NULL AND a.state<>'void' ORDER BY a.start_at`,
    )
  ).rows;
  return {
    asOf: new Date().toISOString(),
    sessions: rows.map((s) => ({
      ...s,
      stale:
        s.state === "review" ||
        Date.now() - +new Date(s.start_at) > cfg.reviewHours * 3600000,
    })),
    confirmedCount: rows.filter(
      (s) =>
        s.state === "active" &&
        Date.now() - +new Date(s.start_at) <= cfg.reviewHours * 3600000 &&
        s.active,
    ).length,
  };
}
export function csvCell(value: unknown) {
  let s = String(value ?? "");
  if (/^[\s]*[=+@\-\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export const csvRow = (row: unknown[]) => row.map(csvCell).join(",") + "\r\n";

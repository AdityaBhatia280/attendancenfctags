import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { DateTime } from "luxon";
import { pool, transaction, audit } from "../server/db.js";
import { hashPassword } from "../server/security.js";
if (process.env.NODE_ENV === "production")
  throw new Error("Seeding is development-only.");
const exists = (
  await pool.query("SELECT 1 FROM members WHERE member_code='DEV-001'")
).rowCount;
if (exists) {
  console.log("Development seed already exists; no records were changed.");
  await pool.end();
  process.exit(0);
}
const password =
  process.env.SEED_PASSWORD || randomBytes(16).toString("base64url");
const hash = await hashPassword(password),
  base = DateTime.now().setZone("America/Chicago").startOf("day");
const names = [
  "Avery Moreno",
  "Morgan Ellis",
  "Jamie Chen",
  "Riley Patel",
  "Sam Rivera",
  "Alex Brooks",
  "Jordan Park",
  "Taylor Reed",
  "Casey Nguyen",
  "Drew Foster",
  "Quinn Bell",
  "Robin Shah",
  "Reese Kim",
  "Cameron Lee",
  "Parker Stone",
  "Skyler Diaz",
  "Emery Fox",
  "Rowan Blake",
  "Finley Ross",
  "Hayden Wu",
  "Dakota Hall",
  "Sage Ortiz",
  "Remy Clark",
  "Jules Adams",
  "Blair Scott",
];
const teams = ["Mechanical", "Programming", "Electrical", "Business", "Design"];
await transaction(async (db) => {
  const ids: string[] = [],
    users: string[] = [];
  for (let i = 0; i < names.length; i++) {
    const [first, last] = names[i].split(" ");
    const m = (
      await db.query(
        "INSERT INTO members(member_code,first_name,last_name,email,kind,subteams,active,approval) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
        [
          `DEV-${String(i + 1).padStart(3, "0")}`,
          first,
          last,
          `${first.toLowerCase()}@radicubs.test`,
          i < 2 ? "mentor" : "student",
          [teams[i % 5]],
          i !== 24,
          i === 23 ? "pending" : "approved",
        ],
      )
    ).rows[0];
    ids.push(m.id);
    const u = (
      await db.query(
        "INSERT INTO users(member_id,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id",
        [
          m.id,
          `${first.toLowerCase()}@radicubs.test`,
          hash,
          i === 0 ? "admin" : i === 1 ? "staff" : "member",
        ],
      )
    ).rows[0];
    users.push(u.id);
  }
  const meetings = [];
  const series = (
    await db.query(
      "INSERT INTO meeting_series(title,timezone,weekdays,local_start,local_end,until_date,created_by) VALUES('Team build night','America/Chicago',ARRAY[2,4],'16:00','19:00',$1,$2) RETURNING id",
      [base.plus({ days: 28 }).toISODate(), users[0]],
    )
  ).rows[0].id;
  for (let d = -55; d <= 28; d++) {
    const day = base.plus({ days: d });
    if (![2, 4, 6].includes(day.weekday)) continue;
    const start = day.set({ hour: day.weekday === 6 ? 10 : 16 }),
      end = start.plus({ hours: 3 });
    const cancelled = d === -10 || d === 7;
    const meeting = (
      await db.query(
        "INSERT INTO meetings(series_id,title,start_at,end_at,room,category,cancelled,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
        [
          series,
          day.weekday === 6 ? "Saturday open workshop" : "Team build night",
          start.toISO(),
          end.toISO(),
          "Robotics room",
          day.weekday === 6 ? "Open workshop" : "Team work",
          cancelled,
          cancelled
            ? "Room unavailable."
            : "Build, test, and document together.",
        ],
      )
    ).rows[0];
    meetings.push(meeting);
    for (let i = 2; i < 23; i++)
      if ((i + d + 60) % 4 !== 0)
        await db.query(
          "INSERT INTO rsvps(meeting_id,member_id,response) VALUES($1,$2,$3)",
          [meeting.id, ids[i], (i + d + 60) % 6 === 0 ? "maybe" : "going"],
        );
    if (d >= 0 || cancelled) continue;
    for (let i = 2; i < 23; i++) {
      if ((i + d + 60) % 5 === 0) continue;
      const s = start.plus({ minutes: (i * 7 + d + 60) % 55 }),
        e = end.minus({ minutes: (i * 11 + d + 60) % 65 });
      await db.query(
        "INSERT INTO attendance(member_id,start_at,end_at,source,meeting_id,category,subteams,season,original) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          ids[i],
          s.toISO(),
          e.toISO(),
          "development seed",
          meeting.id,
          meeting.category,
          [teams[i % 5]],
          "2026–27",
          {
            member_id: ids[i],
            start_at: s.toUTC().toISO(),
            end_at: e.toUTC().toISO(),
          },
        ],
      );
    }
  }
  const now = DateTime.now().setZone("America/Chicago");
  for (let i = 3; i < 10; i++) {
    const start = now.minus({ minutes: 25 + i * 8 });
    await db.query(
      "INSERT INTO attendance(member_id,start_at,source,subteams,season,original) VALUES($1,$2,$3,$4,$5,$6)",
      [
        ids[i],
        start.toISO(),
        "development seed",
        [teams[i % 5]],
        "2026–27",
        { member_id: ids[i], start_at: start.toUTC().toISO(), end_at: null },
      ],
    );
  }
  const staleStart = base.minus({ days: 1 }).set({ hour: 21 });
  await db.query(
    "INSERT INTO attendance(member_id,start_at,source,subteams,season,state,original) VALUES($1,$2,'development seed',$3,'2026–27','review',$4)",
    [
      ids[10],
      staleStart.toISO(),
      [teams[0]],
      {
        member_id: ids[10],
        start_at: staleStart.toUTC().toISO(),
        end_at: null,
      },
    ],
  );
  const cross = base.minus({ days: 3 }).set({ hour: 23 }),
    crossEnd = cross.plus({ hours: 2 });
  await db.query(
    "INSERT INTO attendance(member_id,start_at,end_at,source,subteams,season,original) VALUES($1,$2,$3,'development seed',$4,'2026–27',$5)",
    [
      ids[2],
      cross.toISO(),
      crossEnd.toISO(),
      [teams[2]],
      {
        member_id: ids[2],
        start_at: cross.toUTC().toISO(),
        end_at: crossEnd.toUTC().toISO(),
      },
    ],
  );
  for (let i = 0; i < 3; i++) {
    const start = base.minus({ days: 2 + i }).set({ hour: 11 }),
      end = start.plus({ hours: 1 });
    await db.query(
      "INSERT INTO corrections(member_id,proposed,reason,state,response,reviewer_id,reviewed_at) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        ids[12 + i],
        {
          startAt: start.toUTC().toISO(),
          endAt: end.toUTC().toISO(),
          category: "Documentation",
        },
        "Forgot to record my workshop attendance.",
        ["pending", "approved", "rejected"][i],
        i ? "Reviewed against meeting notes." : null,
        i ? users[1] : null,
        i ? now.toISO() : null,
      ],
    );
    if (i === 1)
      await db.query(
        "INSERT INTO attendance(member_id,start_at,end_at,source,category,subteams,season,original) VALUES($1,$2,$3,'approved request','Documentation',$4,'2026–27',$5)",
        [
          ids[13],
          start.toISO(),
          end.toISO(),
          [teams[3]],
          { start_at: start.toUTC().toISO(), end_at: end.toUTC().toISO() },
        ],
      );
  }
  const example = (
    await db.query(
      "SELECT * FROM attendance WHERE member_id=$1 AND end_at IS NOT NULL ORDER BY start_at LIMIT 1",
      [ids[4]],
    )
  ).rows[0];
  await db.query("UPDATE attendance SET state='void',version=2 WHERE id=$1", [
    example.id,
  ]);
  await audit(
    db,
    users[0],
    "void",
    example.id,
    example,
    { ...example, state: "void" },
    "Duplicate entry identified during review.",
    "seed-void",
  );
  const restored = (
    await db.query(
      "SELECT * FROM attendance WHERE member_id=$1 AND end_at IS NOT NULL ORDER BY start_at LIMIT 1",
      [ids[5]],
    )
  ).rows[0];
  await audit(
    db,
    users[0],
    "void",
    restored.id,
    restored,
    { ...restored, state: "void" },
    "Entry held for verification.",
    "seed-restore-1",
  );
  await audit(
    db,
    users[0],
    "restore",
    restored.id,
    { ...restored, state: "void" },
    restored,
    "Attendance confirmed against build log.",
    "seed-restore-2",
  );
  for (const seconds of [1800, -600])
    await db.query(
      "INSERT INTO adjustments(member_id,seconds,effective_at,reason,season,subteams,actor_id) VALUES($1,$2,$3,$4,'2026–27',$5,$6)",
      [
        ids[2],
        seconds,
        base.minus({ days: 2 }).set({ hour: 12 }).toISO(),
        seconds > 0
          ? "Approved remote documentation time."
          : "Corrected duplicate credited time.",
        [teams[2]],
        users[0],
      ],
    );
  await db.query(
    "INSERT INTO goals(title,target_hours,start_at,end_at,season) VALUES('Season contribution',80,$1,$2,'2026–27')",
    [
      base.startOf("month").minus({ months: 2 }).toISO(),
      base.plus({ months: 5 }).startOf("month").toISO(),
    ],
  );
  await db.query(
    "INSERT INTO notifications(member_id,title,body,dedupe) VALUES($1,'Welcome to Radicubs attendance','Use the shared entry link when you arrive and leave. Check your hours any time.','seed-welcome')",
    [ids[2]],
  );
  await audit(
    db,
    users[0],
    "development-seed",
    "seed",
    null,
    { members: 25, historyWeeks: 8 },
    "Fictional development fixtures.",
    "seed-v1",
    "development seed",
  );
});
await mkdir(".local", { recursive: true });
await writeFile(
  ".local/dev-access.txt",
  `DEVELOPMENT ONLY — fictional accounts\nAdmin: avery@radicubs.test\nStaff: morgan@radicubs.test\nMember: jamie@radicubs.test\nPassword: ${password}\nAll fictional accounts share this generated development password. Never seed production.\n`,
);
console.log(
  "Seeded 25 fictional members and eight weeks of attendance. Generated credentials are in .local/dev-access.txt (ignored by Git).",
);
await pool.end();

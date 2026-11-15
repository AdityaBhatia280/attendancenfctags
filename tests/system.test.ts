import { beforeAll, afterAll, describe, it, expect } from "vitest";
import pg from "pg";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { DateTime } from "luxon";
import { mkdir, writeFile, unlink } from "node:fs/promises";
const baseUrl =
  process.env.DATABASE_URL ||
  "postgresql://radicubs:local-development-only@127.0.0.1:54329/radicubs";
const name = `radicubs_test_${Date.now()}`;
const owner = new pg.Pool({ connectionString: baseUrl });
let db: any,
  app: any,
  security: any,
  times: any,
  metrics: any,
  calendar: any,
  admin: any,
  staff: any,
  member: any,
  other: any,
  passwordHash: string;
const password = "Test-only-password-7503";
async function newMember(role = "member", status = "approved", active = true) {
  const key = randomUUID().slice(0, 8);
  const m = (
    await db.pool.query(
      "INSERT INTO members(member_code,first_name,last_name,email,subteams,approval,active) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
      [
        key,
        "Test",
        key,
        `${key}@example.test`,
        ["Programming"],
        status,
        active,
      ],
    )
  ).rows[0];
  const u = (
    await db.pool.query(
      "INSERT INTO users(member_id,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING *",
      [m.id, m.email, passwordHash, role],
    )
  ).rows[0];
  const agent = request.agent(app);
  let boot = await agent.get("/api/bootstrap");
  const login = await agent
    .post("/api/auth/login")
    .set("x-csrf-token", boot.body.csrf)
    .send({ email: m.email, password, returnTo: "/tap/room" });
  boot = await agent.get("/api/bootstrap");
  return { m, u, agent, csrf: boot.body.csrf, login };
}
async function post(user: any, path: string, body: any, key = randomUUID()) {
  return user.agent
    .post("/api" + path)
    .set("x-csrf-token", user.csrf)
    .set("idempotency-key", key)
    .send(body);
}
async function historical(
  user: any,
  start = "2026-05-01T12:00:00Z",
  end = "2026-05-01T14:00:00Z",
) {
  const r = await post(admin, "/admin/attendance", {
    memberId: user.m.id,
    startAt: start,
    endAt: end,
    reason: "Verified historical visit",
    category: "Team work",
  });
  expect(r.status, r.text).toBe(200);
  return r.body;
}
beforeAll(async () => {
  if (!/^radicubs_test_\d+$/.test(name))
    throw new Error("Unsafe test database name.");
  await owner.query(`CREATE DATABASE "${name}"`);
  const target = new URL(baseUrl);
  target.pathname = "/" + name;
  process.env.DATABASE_URL = target.toString();
  process.env.SESSION_SECRET =
    "test-session-secret-that-is-over-forty-characters-long";
  db = await import("../server/db");
  security = await import("../server/security");
  times = await import("../server/time");
  metrics = await import("../server/reporting");
  calendar = await import("../server/calendar");
  await (await import("../scripts/migrate")).migrate();
  app = (await import("../server/app")).createApp();
  passwordHash = await security.hashPassword(password);
  admin = await newMember("admin");
  staff = await newMember("staff");
  member = await newMember();
  other = await newMember();
});
afterAll(async () => {
  if (db) await db.pool.end();
  if (/^radicubs_test_\d+$/.test(name))
    await owner.query(`DROP DATABASE IF EXISTS "${name}" WITH(FORCE)`);
  await owner.end();
});
describe("real PostgreSQL authentication and attendance", () => {
  it("accepts a stable case-insensitive user ID and renews saved login across tab requests", async () => {
    const fresh = request.agent(app);
    const boot = (await fresh.get("/api/bootstrap")).body;
    const login = await fresh
      .post("/api/auth/login")
      .set("x-csrf-token", boot.csrf)
      .send({
        identifier: member.u.username.toUpperCase(),
        password,
        returnTo: "/tap/room",
      });
    expect(login.status, login.text).toBe(200);
    expect(login.body.username).toBe(member.u.username);
    const cookie = (login.headers["set-cookie"] as unknown as string[]).find(
      (s: string) => s.startsWith("radicubs.sid="),
    )!;
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    const expires = new Date(cookie.match(/Expires=([^;]+)/)![1]);
    expect(expires.getTime() - Date.now()).toBeGreaterThan(300 * 86400000);
    const oldExpiry = new Date(Date.now() + 86400000).toISOString();
    await db.pool.query(
      "UPDATE auth_sessions SET expire=($2::text)::timestamptz,sess=jsonb_set(sess::jsonb,'{cookie,expires}',to_jsonb($2::text))::json WHERE sess->>'userId'=$1",
      [member.u.id, oldExpiry],
    );
    const next = await request(app)
      .get("/api/bootstrap")
      .set("Cookie", cookie.split(";")[0]);
    expect(next.body.user.member_id).toBe(member.m.id);
    expect(
      (next.headers["set-cookie"] as unknown as string[]).some((s: string) =>
        s.startsWith("radicubs.sid="),
      ),
    ).toBe(true);
    const renewed = (
      await db.pool.query(
        "SELECT expire FROM auth_sessions WHERE sess->>'userId'=$1 ORDER BY expire DESC LIMIT 1",
        [member.u.id],
      )
    ).rows[0];
    expect(+new Date(renewed.expire) - Date.now()).toBeGreaterThan(
      300 * 86400000,
    );
  });
  it("assigns unique first-name/last-initial IDs and retains them after roster name edits", async () => {
    const ids = [];
    for (let i = 0; i < 2; i++) {
      const mid = (
        await db.pool.query(
          "INSERT INTO members(member_code,first_name,last_name,email) VALUES($1,'Avery','Brown',$2) RETURNING id",
          [randomUUID(), `${randomUUID()}@example.test`],
        )
      ).rows[0].id;
      const account = (
        await db.pool.query(
          "INSERT INTO users(member_id,email,password_hash) SELECT id,email,$2 FROM members WHERE id=$1 RETURNING username",
          [mid, passwordHash],
        )
      ).rows[0];
      ids.push({ mid, username: account.username });
    }
    expect(ids.map((i) => i.username)).toEqual(["averyb", "averyb2"]);
    await db.pool.query("UPDATE members SET first_name='Renamed' WHERE id=$1", [
      ids[0].mid,
    ]);
    expect(
      (
        await db.pool.query("SELECT username FROM users WHERE member_id=$1", [
          ids[0].mid,
        ])
      ).rows[0].username,
    ).toBe("averyb");
  });
  it("still requires the password when signing in with a user ID", async () => {
    const agent = request.agent(app),
      csrf = (await agent.get("/api/bootstrap")).body.csrf;
    expect(
      (
        await agent
          .post("/api/auth/login")
          .set("x-csrf-token", csrf)
          .send({ identifier: member.u.username })
      ).status,
    ).toBe(400);
    expect((await agent.get("/api/bootstrap")).body.user).toBe(null);
  });
  it("counts rejected attempts while still replaying committed receipts under the limit", async () => {
    const u = await newMember(),
      key = randomUUID();
    const first = await post(u, "/attendance/check-in", {}, key);
    expect(first.status, first.text).toBe(200);
    await db.pool.query(
      "UPDATE rate_limits SET count=179,expires_at=now()+interval '1 minute' WHERE key=$1",
      [`mutation:${u.u.id}`],
    );
    expect((await post(u, "/attendance/check-in", {})).body.error.code).toBe(
      "ALREADY_IN",
    );
    expect((await post(u, "/attendance/check-in", {})).status).toBe(429);
    const retry = await post(u, "/attendance/check-in", {}, key);
    expect(retry.status, retry.text).toBe(200);
    expect(retry.body).toEqual(first.body);
  });
  it("preserves a safe return path and GET requests never create attendance", async () => {
    expect(member.login.body.returnTo).toBe("/tap/room");
    const before = (await db.pool.query("SELECT count(*) FROM attendance"))
      .rows[0].count;
    for (let i = 0; i < 3; i++) await member.agent.get("/api/me").expect(200);
    expect(
      (await db.pool.query("SELECT count(*) FROM attendance")).rows[0].count,
    ).toBe(before);
    const { safeReturn } = await import("../server/app");
    expect(safeReturn("//attacker.test")).toBe("/tap/room");
    expect(safeReturn("/admin/reports")).toBe("/admin/reports");
  });
  it("uses identity of two authenticated accounts at the same entry endpoint", async () => {
    const a = await post(member, "/attendance/check-in", {}),
      b = await post(other, "/attendance/check-in", {});
    expect(a.status, a.text).toBe(200);
    expect(b.status, b.text).toBe(200);
    expect(a.body.session.member_id).toBe(member.m.id);
    expect(b.body.session.member_id).toBe(other.m.id);
  });
  it("retries one check-in even after later checkout, with exact committed receipt", async () => {
    const u = await newMember(),
      key = randomUUID();
    const first = await post(u, "/attendance/check-in", {}, key);
    const s = first.body.session;
    const out = await post(u, "/attendance/check-out", {
      sessionId: s.id,
      version: s.version,
    });
    expect(out.status, out.text).toBe(200);
    const retry = await post(u, "/attendance/check-in", {}, key);
    expect(retry.body).toEqual(first.body);
    expect(
      (
        await db.pool.query(
          "SELECT count(*) FROM attendance WHERE member_id=$1",
          [u.m.id],
        )
      ).rows[0].count,
    ).toBe("1");
    expect(out.body.seconds).toBeGreaterThan(0);
    const reloaded = await u.agent.get("/api/me");
    expect(reloaded.body.open).toBe(null);
  });
  it("handles concurrent duplicate keys and competing tabs without duplicate open sessions", async () => {
    const u = await newMember(),
      key = randomUUID();
    const same = await Promise.all([
      post(u, "/attendance/check-in", {}, key),
      post(u, "/attendance/check-in", {}, key),
    ]);
    expect(same.map((r) => r.status)).toEqual([200, 200]);
    expect(same[0].body.session.id).toBe(same[1].body.session.id);
    const tabs = await Promise.all([
      post(u, "/attendance/check-in", {}),
      post(u, "/attendance/check-in", {}),
    ]);
    expect(tabs.every((r) => r.status === 409)).toBe(true);
    expect(
      (
        await db.pool.query(
          "SELECT count(*) FROM attendance WHERE member_id=$1 AND end_at IS NULL AND state<>'void'",
          [u.m.id],
        )
      ).rows[0].count,
    ).toBe("1");
  });
  it("rejects old checkout requests against replacement sessions", async () => {
    const u = await newMember(),
      first = (await post(u, "/attendance/check-in", {})).body.session;
    await post(u, "/attendance/check-out", {
      sessionId: first.id,
      version: first.version,
    });
    const second = (await post(u, "/attendance/check-in", {})).body.session;
    const stale = await post(u, "/attendance/check-out", {
      sessionId: first.id,
      version: first.version,
    });
    expect(stale.status).toBe(409);
    expect((await u.agent.get("/api/me")).body.open.id).toBe(second.id);
  });
  it("prevents client times, CSRF, cross-origin writes, and foreign identity", async () => {
    expect(
      (await post(member, "/attendance/check-in", { startAt: "2020-01-01" }))
        .status,
    ).toBe(403);
    expect(
      (await post(member, "/attendance/check-in", { memberId: other.m.id }))
        .status,
    ).toBe(403);
    expect(
      (await member.agent.post("/api/attendance/check-in").send({})).status,
    ).toBe(403);
    expect(
      (
        await member.agent
          .post("/api/attendance/check-in")
          .set("x-csrf-token", member.csrf)
          .set("Origin", "https://wrong.test")
          .send({})
      ).status,
    ).toBe(403);
  });
  it("enforces ownership, review and export permissions", async () => {
    const session = (
      await db.pool.query("SELECT id FROM attendance WHERE member_id=$1", [
        other.m.id,
      ])
    ).rows[0];
    expect((await member.agent.get(`/api/sessions/${session.id}`)).status).toBe(
      403,
    );
    expect((await member.agent.get("/api/exports/roster")).status).toBe(403);
    expect((await post(member, "/admin/attendance", {})).status).toBe(403);
    expect(
      (await post(member, "/corrections/" + randomUUID() + "/review", {}))
        .status,
    ).toBe(403);
    expect(
      (
        await member.agent.get("/api/history?memberId=" + other.m.id)
      ).body.rows.every((s: any) => s.member_id === member.m.id),
    ).toBe(true);
  });
  it("blocks pending/inactive accounts and revoked sessions", async () => {
    const pending = await newMember("member", "pending"),
      inactive = await newMember("member", "approved", false);
    expect((await post(pending, "/attendance/check-in", {})).status).toBe(403);
    expect(inactive.login.status).toBe(401);
    const u = await newMember();
    await post(u, "/auth/revoke", {});
    expect((await u.agent.get("/api/me")).status).toBe(401);
  });
  it("requires review for stale sessions without crediting elapsed time", async () => {
    const u = await newMember();
    const start = DateTime.now().minus({ hours: 13 }).toISO();
    const s = (
      await db.pool.query(
        "INSERT INTO attendance(member_id,start_at,source,subteams,season,original) VALUES($1,$2,'test','{}','2026–27',$3) RETURNING *",
        [u.m.id, start, { start_at: start, end_at: null }],
      )
    ).rows[0];
    const out = await post(u, "/attendance/check-out", {
      sessionId: s.id,
      version: 1,
    });
    expect(out.body.error.code).toBe("STALE_SESSION");
    const me = await u.agent.get("/api/me");
    expect(me.body.open.stale).toBe(true);
    expect(me.body.totals.today).toBe(0);
  });
});
describe("audited administration and lifecycle", () => {
  it("requires reasons, detects conflicts, rejects overlaps and preserves original values", async () => {
    const u = await newMember(),
      s = await historical(u);
    const body = {
      version: s.version,
      memberId: u.m.id,
      startAt: s.start_at,
      endAt: "2026-05-01T15:00:00Z",
      reason: "Corrected checkout from log",
    };
    const edit = await post(staff, `/admin/attendance/${s.id}`, body);
    expect(edit.status, edit.text).toBe(200);
    expect(edit.body.original).toEqual(s.original);
    expect((await post(staff, `/admin/attendance/${s.id}`, body)).status).toBe(
      409,
    );
    expect(
      (
        await post(staff, "/admin/attendance", {
          memberId: u.m.id,
          startAt: s.start_at,
          endAt: s.end_at,
          reason: "Overlap attempt",
        })
      ).body.error.code,
    ).toBe("OVERLAP");
    expect(
      (
        await post(staff, `/admin/attendance/${s.id}`, {
          ...body,
          version: 2,
          reason: "",
        })
      ).body.error.code,
    ).toBe("REASON_REQUIRED");
    await expect(
      db.pool.query("UPDATE audit SET reason='tamper' WHERE target=$1", [s.id]),
    ).rejects.toThrow("append-only");
    await expect(
      db.pool.query("UPDATE attendance SET original='{}' WHERE id=$1", [s.id]),
    ).rejects.toThrow("immutable");
  });
  it("voids/restores session totals and counts signed adjustments once", async () => {
    const u = await newMember(),
      s = await historical(u);
    const filter = { from: "2026-05-01", to: "2026-05-01", memberId: u.m.id };
    expect((await metrics.report(filter)).creditedSeconds).toBe(7200);
    const a = await post(admin, `/admin/attendance/${s.id}`, {
      version: 1,
      startAt: s.start_at,
      endAt: s.end_at,
      action: "void",
      reason: "Confirmed mistaken entry",
    });
    expect(a.status, a.text).toBe(200);
    expect((await metrics.report(filter)).creditedSeconds).toBe(0);
    const restore = await post(admin, `/admin/attendance/${s.id}`, {
      version: 2,
      startAt: s.start_at,
      endAt: s.end_at,
      action: "restore",
      reason: "Entry verified and restored",
    });
    expect(restore.status, restore.text).toBe(200);
    const key = randomUUID(),
      body = {
        memberId: u.m.id,
        seconds: -600,
        effectiveAt: "2026-05-01T18:00:00Z",
        reason: "Duplicate credit correction",
      };
    await post(staff, "/adjustments", body, key);
    await post(staff, "/adjustments", body, key);
    expect((await metrics.report(filter)).creditedSeconds).toBe(6600);
    expect(
      (await post(staff, "/adjustments", { ...body, seconds: -10000 })).body
        .error.code,
    ).toBe("NEGATIVE_TOTAL");
  });
  it("binds single-use invitations, expiry, and recovery to the intended member", async () => {
    const memberId = (
      await db.pool.query(
        "INSERT INTO members(member_code,first_name,last_name,email) VALUES($1,'Invited','Person',$2) RETURNING id",
        [randomUUID(), `${randomUUID()}@example.test`],
      )
    ).rows[0].id;
    const inv = await post(admin, `/members/${memberId}/invite`, {
      reason: "Approved member enrollment",
    });
    expect(inv.status, inv.text).toBe(200);
    const t = inv.body.url.split("#")[1],
      agent = request.agent(app),
      csrf = (await agent.get("/api/bootstrap")).body.csrf;
    const redeem = await agent
      .post("/api/auth/redeem")
      .set("x-csrf-token", csrf)
      .send({ token: t, password });
    expect(redeem.status, redeem.text).toBe(200);
    expect(
      (
        await agent
          .post("/api/auth/redeem")
          .set("x-csrf-token", csrf)
          .send({ token: t, password })
      ).status,
    ).toBe(400);
    const user = (
      await db.pool.query("SELECT member_id FROM users WHERE member_id=$1", [
        memberId,
      ])
    ).rows[0];
    expect(user.member_id).toBe(memberId);
    const expired = security.token();
    await db.pool.query(
      "INSERT INTO invitations(member_id,token_hash,expires_at) VALUES($1,$2,now()-interval '1 day')",
      [memberId, security.hashToken(expired)],
    );
    expect(
      (
        await agent
          .post("/api/auth/redeem")
          .set("x-csrf-token", csrf)
          .send({ token: expired, password })
      ).body.error.code,
    ).toBe("INVITATION_EXPIRED");
  });
  it("reviews requests with optimistic concurrency and prevents self-approval", async () => {
    const u = await newMember();
    const proposed = {
      startAt: "2026-04-01T10:00:00-05:00",
      endAt: "2026-04-01T11:00:00-05:00",
      reason: "Forgot my meeting check-in",
    };
    const c = await post(u, "/corrections", proposed);
    expect(c.status, c.text).toBe(200);
    const review = await post(staff, `/corrections/${c.body.id}/review`, {
      decision: "approved",
      response: "Verified against the meeting log",
    });
    expect(review.status, review.text).toBe(200);
    expect(
      (
        await db.pool.query(
          "SELECT count(*) FROM attendance WHERE member_id=$1",
          [u.m.id],
        )
      ).rows[0].count,
    ).toBe("1");
    const self = await post(staff, "/corrections", proposed);
    expect(
      (
        await post(staff, `/corrections/${self.body.id}/review`, {
          decision: "approved",
          response: "I approve my own time",
        })
      ).status,
    ).toBe(403);
  });
  it("protects last admin and requires explicit resolution before archive", async () => {
    expect(
      (
        await post(admin, `/staff/${admin.u.id}/role`, {
          role: "member",
          reason: "Try demoting the last admin",
        })
      ).body.error.code,
    ).toBe("LAST_ADMIN");
    const m = member.m;
    const body = {
      memberCode: m.member_code,
      firstName: m.first_name,
      lastName: m.last_name,
      email: m.email,
      kind: m.kind,
      subteams: m.subteams,
      season: m.season,
      approval: "approved",
      active: false,
      version: m.version,
      reason: "Archive this test member",
    };
    expect((await post(admin, `/members/${m.id}`, body)).body.error.code).toBe(
      "OPEN_SESSION",
    );
  });
});
describe("calendar, reporting, privacy and imports", () => {
  it("serves built JavaScript as JavaScript and never returns the SPA for missing assets", async () => {
    const { default: entry } = await import("../app");
    const filename = `vercel-asset-${randomUUID()}.js`;
    const path = `public/assets/${filename}`;
    await mkdir("public/assets", { recursive: true });
    await writeFile(path, "export const regression = true;", { flag: "wx" });
    try {
      const asset = await request(entry).get(`/assets/${filename}`);
      expect(asset.status, asset.text).toBe(200);
      expect(asset.headers["content-type"]).toMatch(/javascript/);
      expect(asset.text).toContain("export const regression");
      expect(
        (await request(entry).get("/assets/missing-regression-asset.js"))
          .status,
      ).toBe(404);
    } finally {
      await unlink(path);
    }
  });
  it("serves the Vercel application entry and preserves the protected API", async () => {
    const { default: entry } = await import("../app");
    expect((await request(entry).get("/api/health")).body.ok).toBe(true);
    expect((await request(entry).get("/api/members")).status).toBe(401);
  });
  it("provides an admin-only QR fallback only after a public HTTPS URL is configured", async () => {
    const { config } = await import("../server/config");
    const original = config.publicUrl;
    try {
      config.publicUrl = "";
      expect((await admin.agent.get("/api/tag/qr")).body.error.code).toBe(
        "HOST_NOT_CONFIGURED",
      );
      config.publicUrl = "https://attendance.radicubs.org";
      expect((await member.agent.get("/api/tag/qr")).status).toBe(403);
      const qr = await admin.agent.get("/api/tag/qr");
      expect(qr.status).toBe(200);
      expect(qr.headers["content-type"]).toContain("image/svg+xml");
      expect(Buffer.from(qr.body).toString()).toContain("<svg");
      expect(
        (await admin.agent.get("/api/bootstrap")).body.publicUrl + "/tap/room",
      ).toBe("https://attendance.radicubs.org/tap/room");
    } finally {
      config.publicUrl = original;
    }
  });
  it("creates and edits date-bound goals using real local-date form inputs", async () => {
    expect(times.instant("2026-06-01")).toBe("2026-06-01T05:00:00.000Z");
    const created = await post(admin, "/goals", {
      title: "Test season contribution",
      memberId: member.m.id,
      targetHours: 80,
      startAt: "2026-06-01",
      endAt: "2027-06-01",
      season: "2026–27",
      threshold: 80,
      reason: "Assign a reviewed member goal",
    });
    expect(created.status, created.text).toBe(200);
    const edited = await post(admin, `/goals/${created.body.id}`, {
      title: "Updated goal",
      targetHours: 100,
      endAt: "2027-07-01",
      threshold: 75,
      reason: "Update contribution target",
    });
    expect(edited.status, edited.text).toBe(200);
    expect(Number(edited.body.target_hours)).toBe(100);
    expect(
      (await member.agent.get("/api/goals")).body.some(
        (g: any) => g.id === created.body.id,
      ),
    ).toBe(true);
  });
  it("runs review jobs idempotently without fabricating a checkout or credit", async () => {
    const { jobs } = await import("../scripts/jobs");
    const first = await jobs();
    expect(first.staleFlagged).toBeGreaterThan(0);
    const second = await jobs();
    expect(second.staleFlagged).toBe(0);
    const flagged = (
      await db.pool.query("SELECT * FROM attendance WHERE state='review'")
    ).rows;
    expect(flagged.every((s: any) => s.end_at === null)).toBe(true);
  });
  it("reports actual per-record bulk failures and preserves negative-credit constraints", async () => {
    const u = await newMember(),
      s = await historical(u);
    await post(admin, "/adjustments", {
      memberId: u.m.id,
      seconds: -600,
      effectiveAt: "2026-05-01T15:00:00Z",
      reason: "Reviewed adjustment ledger",
    });
    const result = await post(admin, "/admin/attendance/actions/bulk", {
      items: [
        {
          id: s.id,
          version: 1,
          action: "void",
          startAt: s.start_at,
          endAt: s.end_at,
          reason: "Try bulk void with credit dependencies",
        },
      ],
    });
    expect(result.status, result.text).toBe(200);
    expect(result.body[0].ok).toBe(false);
    expect(result.body[0].error).toContain("negative");
    expect(
      (await db.pool.query("SELECT state FROM attendance WHERE id=$1", [s.id]))
        .rows[0].state,
    ).toBe("active");
  });
  it("clips midnight intervals and accounts for both daylight-saving offsets", () => {
    const from = "2026-11-01T05:00:00Z",
      to = "2026-11-02T06:00:00Z";
    expect((+new Date(to) - +new Date(from)) / 3600000).toBe(25);
    expect(() => times.instant("2026-11-01T01:30")).toThrow("ambiguous");
    expect(() => times.instant("2026-03-08T02:30")).toThrow("missing");
    expect(times.instant("2026-11-01T01:30-05:00")).not.toBe(
      times.instant("2026-11-01T01:30-06:00"),
    );
    expect(
      times.clippedSeconds(
        "2026-05-01T23:00:00Z",
        "2026-05-02T02:00:00Z",
        "2026-05-02T00:00:00Z",
        "2026-05-03T00:00:00Z",
      ),
    ).toBe(7200);
  });
  it("computes real peak overlap, weekday samples including zeros, and exact hours", () => {
    const s = (id: string, start: string, end: string) => ({
      member_id: id,
      first_name: id,
      last_name: "Test",
      member_code: id,
      subteams: ["Programming"],
      category: "Team work",
      start_at: start,
      end_at: end,
      credited_seconds: null,
    });
    const result = metrics.computeMetrics(
      [
        s("a", "2026-05-04T10:00:00Z", "2026-05-04T12:00:00Z"),
        s("b", "2026-05-04T11:00:00Z", "2026-05-04T13:00:00Z"),
        s("a", "2026-05-04T15:00:00Z", "2026-05-04T16:00:00Z"),
      ],
      [],
      "2026-05-04T05:00:00Z",
      "2026-05-18T05:00:00Z",
      "America/Chicago",
    );
    expect(result.recordedSeconds).toBe(18000);
    expect(result.peakOccupancy).toBe(2);
    expect(result.uniqueParticipants).toBe(2);
    expect(result.weekdays[0]).toEqual({
      day: "Mon",
      sampleSize: 2,
      average: 1,
    });
    expect(result.daily.length).toBe(14);
  });
  it("expands weekly wall-clock recurrence through DST and skips holidays", () => {
    const rows = calendar.expandWeekly({
      startAt: "2026-10-25T16:00",
      endAt: "2026-10-25T18:00",
      weekdays: [7],
      until: "2026-11-15",
      holidays: ["2026-11-08"],
      timezone: "America/Chicago",
    });
    expect(rows.length).toBe(3);
    expect(rows[0].start).toContain("21:00");
    expect(rows[1].start).toContain("22:00");
  });
  it("creates, cancels and RSVPs a real meeting without recording attendance", async () => {
    const body = {
      title: "Integration build night",
      startAt: DateTime.now().plus({ days: 2 }).toISO(),
      endAt: DateTime.now().plus({ days: 2, hours: 2 }).toISO(),
      reason: "Schedule team build night",
      capacity: 1,
    };
    const created = await post(admin, "/meetings", body);
    expect(created.status, created.text).toBe(200);
    const m = created.body[0];
    expect(
      (await post(member, `/meetings/${m.id}/rsvp`, { response: "going" }))
        .status,
    ).toBe(200);
    expect(
      (await post(other, `/meetings/${m.id}/rsvp`, { response: "going" })).body
        .error.code,
    ).toBe("CAPACITY");
    const cancelled = await post(admin, `/meetings/${m.id}`, {
      version: 1,
      cancelled: true,
      reason: "Room is unavailable for this occurrence",
    });
    expect(cancelled.status, cancelled.text).toBe(200);
    expect(
      (await post(other, `/meetings/${m.id}/rsvp`, { response: "going" }))
        .status,
    ).toBe(404);
  });
  it("previews invalid rows and imports only explicit reviewed decisions once", async () => {
    const csv =
      "member_code,first_name,last_name,email,subteams,kind,season\nIMPORT-1,First,Person,first@import.test,Programming,student,2026–27\n";
    const body = { kind: "roster", csv, timezone: "America/Chicago" };
    const p = await post(admin, "/imports/preview", body);
    expect(p.body.valid).toBe(1);
    expect(
      (
        await post(admin, "/imports/commit", {
          ...body,
          digest: p.body.digest,
          decisions: {},
          reason: "Reviewed roster batch",
        })
      ).body.error.code,
    ).toBe("DECISION_REQUIRED");
    const result = await post(admin, "/imports/commit", {
      ...body,
      digest: p.body.digest,
      decisions: { 2: "create" },
      reason: "Reviewed roster batch",
    });
    expect(result.status, result.text).toBe(200);
    expect(result.body.applied).toBe(1);
    expect((await post(admin, "/imports/preview", body)).body.invalid).toBe(1);
    const bad = await post(admin, "/imports/preview", {
      kind: "attendance",
      csv: `member_code,start_at,end_at\n${member.m.member_code},2026-01-01T10:00:00Z,2026-01-01T11:00:00Z\n${member.m.member_code},2026-01-01T10:30:00Z,2026-01-01T11:30:00Z\n`,
    });
    expect(bad.body.invalid).toBe(1);
  });
  it("neutralizes formula exports and excludes private fields from display", async () => {
    expect(metrics.csvRow(['=HYPERLINK("x")', "+1", "Normal"])).toContain(
      "'=HYPERLINK",
    );
    const r = await request(app).get("/api/display");
    expect(r.status).toBe(200);
    expect(r.body.names).toEqual([]);
    expect(JSON.stringify(r.body)).not.toContain(member.m.email);
    expect(JSON.stringify(r.body)).not.toContain(member.m.last_name);
    expect((await staff.agent.get("/api/exports/roster")).status).toBe(403);
    expect(
      (
        await admin.agent.get(
          "/api/exports/attendance?from=2026-05-01&to=2026-05-01&anonymous=true",
        )
      ).status,
    ).toBe(200);
  });
  it("revokes scoped display access without an admin login on the display", async () => {
    const cred = await post(admin, "/display/credentials", {
      label: "Test display",
    });
    expect(cred.status, cred.text).toBe(200);
    const agent = request.agent(app),
      csrf = (await agent.get("/api/bootstrap")).body.csrf;
    await agent
      .post("/api/display/connect")
      .set("x-csrf-token", csrf)
      .send({ token: cred.body.token })
      .expect(200);
    expect((await agent.get("/api/display")).body.authorized).toBe(true);
    expect((await agent.get("/api/members")).status).toBe(401);
    await post(admin, `/display/credentials/${cred.body.id}/revoke`, {});
    expect((await agent.get("/api/display")).body.authorized).toBe(false);
  });
});

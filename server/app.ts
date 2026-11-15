import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import helmet from "helmet";
import { randomInt } from "node:crypto";
import { DateTime } from "luxon";
import QRCode from "qrcode";
import { isIP } from "node:net";
import { z } from "zod";
import { config } from "./config.js";
import { pool, AppError, settings, audit, lockMember } from "./db.js";
import {
  authenticate,
  requireRole,
  ownOrStaff,
  hashPassword,
  verifyPassword,
  hashToken,
  token,
  reason,
  rateLimit,
  revokeUser,
} from "./security.js";
import { mutate } from "./mutations.js";
import { recordAttendance, correctSession, adjustment } from "./attendance.js";
import { report, presence, csvRow, type Filters } from "./reporting.js";
import { range, instant } from "./time.js";
import { createMeetings } from "./calendar.js";
import { previewImport, commitImport } from "./imports.js";

declare module "express-session" {
  interface SessionData {
    displayId?: string;
  }
}
const staff = requireRole("staff", "admin"),
  admin = requireRole("admin");
const uuid = z.string().uuid();
const id = (s: unknown) => uuid.parse(s);
export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (config.production) app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: config.production
        ? {
            directives: {
              "script-src": ["'self'"],
              "style-src": ["'self'", "'unsafe-inline'"],
              "img-src": ["'self'", "data:"],
              "connect-src": ["'self'"],
              "font-src": ["'self'"],
            },
          }
        : false,
    }),
  );
  app.use(express.json({ limit: "2mb" }));
  const Store = connectPgSimple(session);
  app.use(
    session({
      name: "radicubs.sid",
      secret: config.secret,
      store: new Store({
        pool,
        tableName: "auth_sessions",
        createTableIfMissing: false,
      }),
      resave: false,
      rolling: true,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: config.production,
        maxAge: 365 * 86400000,
      },
    }),
  );
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use("/api", authenticate);
  app.use("/api", (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    if (
      req.get("origin") &&
      req.get("origin") !== new URL(config.appUrl).origin
    )
      return next(
        new AppError("CSRF", "Origin did not match this application.", 403),
      );
    if (!req.session.csrf || req.get("x-csrf-token") !== req.session.csrf)
      return next(
        new AppError("CSRF", "Your form expired. Reload and try again.", 403),
      );
    next();
  });
  app.get("/api/health", async (_req, res) => {
    await pool.query("SELECT 1");
    res.json({ ok: true, database: "connected" });
  });
  app.get("/api/bootstrap", async (req, res) => {
    req.session.csrf ??= token();
    const cfg = await settings();
    res.json({
      csrf: req.session.csrf,
      user: req.identity || null,
      settings: cfg.value,
      settingsVersion: cfg.version,
      development: !config.production,
      recoveryContact: config.recoveryContact,
      publicUrl: validPublicUrl(),
      now: new Date().toISOString(),
    });
  });
  app.post("/api/auth/login", async (req, res) => {
    await rateLimit(`login:${req.ip}`, 30, 900);
    const { identifier, email, password } = z
      .object({
        identifier: z.string().trim().min(1).max(254).optional(),
        email: z.email().optional(),
        password: z.string().min(1).max(200),
      })
      .refine((v) => !!(v.identifier || v.email), {
        message: "Enter your email or user ID.",
        path: ["identifier"],
      })
      .parse(req.body);
    const login = (identifier || email!).trim().toLowerCase();
    const u = (
      await pool.query(
        "SELECT u.*,m.active FROM users u JOIN members m ON m.id=u.member_id WHERE lower(u.email)=$1 OR u.username=$1",
        [login],
      )
    ).rows[0];
    if (!u || !(await verifyPassword(password, u.password_hash)) || !u.active)
      throw new AppError(
        "INVALID_CREDENTIALS",
        "Email / user ID or password is incorrect, or the account is inactive.",
        401,
      );
    await new Promise<void>((resolve, reject) =>
      req.session.regenerate((e) => (e ? reject(e) : resolve())),
    );
    req.session.userId = u.id;
    req.session.authVersion = u.auth_version;
    req.session.csrf = token();
    req.session.issuedAt = Date.now();
    req.session.cookie.maxAge = (await settings()).value.sessionDays * 86400000;
    await new Promise<void>((resolve, reject) =>
      req.session.save((e) => (e ? reject(e) : resolve())),
    );
    res.json({
      ok: true,
      csrf: req.session.csrf,
      returnTo: safeReturn(req.body.returnTo),
      username: u.username,
      role: u.role,
    });
  });
  app.post("/api/auth/logout", async (req, res) => {
    await new Promise<void>((resolve, reject) =>
      req.session.destroy((e) => (e ? reject(e) : resolve())),
    );
    res.clearCookie("radicubs.sid");
    res.json({ ok: true });
  });
  app.post("/api/auth/revoke", requireRole(), async (req, res) => {
    res.json(
      await mutation(req, "revoke-sessions", async (db) => {
        await revokeUser(db, req.identity!.id);
        return { ok: true };
      }),
    );
  });
  app.post("/api/auth/redeem", async (req, res) => {
    await rateLimit(`redeem:${req.ip}`, 15, 900);
    const body = z
      .object({
        token: z.string().min(20).max(100),
        password: z.string().min(12).max(200),
      })
      .parse(req.body);
    const result = await import("./db.js").then(({ transaction }) =>
      transaction(async (db) => {
        const inv = (
          await db.query(
            "SELECT * FROM invitations WHERE token_hash=$1 AND expires_at>now() AND redeemed_at IS NULL FOR UPDATE",
            [hashToken(body.token)],
          )
        ).rows[0];
        if (!inv)
          throw new AppError(
            "INVITATION_EXPIRED",
            "This invitation is expired or already used. Ask an administrator for a new link.",
          );
        const m = await lockMember(db, inv.member_id);
        if (!m.active || !m.email)
          throw new AppError(
            "INACTIVE_MEMBER",
            "The intended member must be active with an approved email.",
            403,
          );
        const hash = await hashPassword(body.password);
        if (inv.purpose === "recovery") {
          const u = (
            await db.query(
              "UPDATE users SET password_hash=$1,auth_version=auth_version+1 WHERE member_id=$2 RETURNING id",
              [hash, m.id],
            )
          ).rows[0];
          if (!u)
            throw new AppError("NOT_FOUND", "No account exists for recovery.");
          await revokeUser(db, u.id);
        } else {
          await db.query(
            "INSERT INTO users(member_id,email,password_hash) VALUES($1,$2,$3)",
            [m.id, m.email.toLowerCase(), hash],
          );
        }
        await db.query("UPDATE invitations SET redeemed_at=now() WHERE id=$1", [
          inv.id,
        ]);
        await db.query(
          "UPDATE members SET approval='approved',version=version+1 WHERE id=$1",
          [m.id],
        );
        if (inv.created_by)
          await audit(
            db,
            inv.created_by,
            `redeem-${inv.purpose}`,
            m.id,
            null,
            { redeemed: true },
            "Intended member redeemed invitation",
            inv.id,
            "enrollment",
          );
        const account = (
          await db.query("SELECT username FROM users WHERE member_id=$1", [
            m.id,
          ])
        ).rows[0];
        return { ok: true, username: account.username };
      }),
    );
    res.json(result);
  });
  app.get("/api/me", requireRole(), async (req, res) => {
    const memberId = req.identity!.member_id,
      cfg = (await settings()).value,
      now = DateTime.now().setZone(cfg.timezone);
    const open =
      (
        await pool.query(
          "SELECT a.*,mt.title AS meeting_title FROM attendance a LEFT JOIN meetings mt ON mt.id=a.meeting_id WHERE a.member_id=$1 AND a.end_at IS NULL AND a.state<>'void'",
          [memberId],
        )
      ).rows[0] || null;
    if (open)
      open.stale =
        open.state === "review" ||
        Date.now() - +new Date(open.start_at) > cfg.reviewHours * 3600000;
    const meetings = (
      await pool.query(
        "SELECT * FROM meetings WHERE NOT cancelled AND end_at>now() AND start_at<now()+interval '14 days' AND (cardinality(subteams)=0 OR subteams && $1::text[]) ORDER BY start_at",
        [req.identity!.subteams],
      )
    ).rows;
    const [today, week, season] = await Promise.all([
      report({ from: now.toISODate()!, to: now.toISODate()! }, memberId),
      report(
        {
          from: now
            .minus({ days: (now.weekday - cfg.weekStart + 7) % 7 })
            .toISODate()!,
          to: now.toISODate()!,
        },
        memberId,
      ),
      report(
        {
          from: cfg.seasonStart,
          to: DateTime.fromISO(cfg.seasonEnd).minus({ days: 1 }).toISODate()!,
          season: cfg.season,
        },
        memberId,
      ),
    ]);
    const requests = (
      await pool.query(
        "SELECT * FROM corrections WHERE member_id=$1 ORDER BY created_at DESC LIMIT 20",
        [memberId],
      )
    ).rows;
    const goals = await getGoals(memberId, req.identity!.subteams);
    const notifications = (
      await pool.query(
        "SELECT * FROM notifications WHERE member_id=$1 OR (member_id IS NULL AND $2) ORDER BY created_at DESC LIMIT 30",
        [memberId, req.identity!.role !== "member"],
      )
    ).rows;
    const lastReceipt =
      (
        await pool.query(
          "SELECT outcome FROM attendance_events WHERE member_id=$1 AND action IN ('check-in','check-out') ORDER BY id DESC LIMIT 1",
          [memberId],
        )
      ).rows[0]?.outcome || null;
    res.json({
      open,
      meetings,
      totals: {
        today: today.creditedSeconds,
        todayRecorded: today.recordedSeconds,
        week: week.creditedSeconds,
        season: season.creditedSeconds,
      },
      requests,
      goals,
      notifications,
      lastReceipt,
      now: new Date().toISOString(),
    });
  });
  app.get("/api/history", requireRole(), async (req, res) => {
    const memberId =
      req.identity!.role === "member"
        ? req.identity!.member_id
        : String(req.query.memberId || "");
    if (memberId) id(memberId);
    const cfg = (await settings()).value,
      p = range(req.query.from, req.query.to, cfg.timezone);
    const page = Math.max(1, Number(req.query.page) || 1);
    const values: any[] = [p.start, p.end];
    let where = "a.start_at<$2 AND COALESCE(a.end_at,now())>$1";
    if (memberId) {
      values.push(memberId);
      where += ` AND a.member_id=$${values.length}`;
    }
    for (const [key, col] of [
      ["season", "season"],
      ["category", "category"],
      ["meetingId", "meeting_id"],
    ] as const)
      if (req.query[key]) {
        values.push(String(req.query[key]));
        where += ` AND a.${col}=$${values.length}`;
      }
    if (req.query.subteam) {
      values.push(String(req.query.subteam));
      where += ` AND $${values.length}=ANY(a.subteams)`;
    }
    const count = Number(
      (
        await pool.query(
          `SELECT count(*) FROM attendance a WHERE ${where}`,
          values,
        )
      ).rows[0].count,
    );
    values.push(30, (page - 1) * 30);
    const rows = (
      await pool.query(
        `SELECT a.*,m.first_name,m.last_name,m.preferred_name,m.member_code,mt.title AS meeting_title FROM attendance a JOIN members m ON m.id=a.member_id LEFT JOIN meetings mt ON mt.id=a.meeting_id WHERE ${where} ORDER BY a.start_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values,
      )
    ).rows;
    res.json({ rows, count, page });
  });
  app.get("/api/sessions/:id", requireRole(), async (req, res) => {
    const s = (
      await pool.query("SELECT * FROM attendance WHERE id=$1", [
        id(req.params.id),
      ])
    ).rows[0];
    if (!s) throw new AppError("NOT_FOUND", "Session not found.", 404);
    ownOrStaff(req, s.member_id);
    const changes = (
      await pool.query(
        "SELECT operation,before_value,after_value,created_at,CASE WHEN $2 THEN reason ELSE 'Approved staff correction' END AS reason FROM audit WHERE target=$1 ORDER BY id",
        [s.id, req.identity!.role !== "member"],
      )
    ).rows;
    res.json({ session: s, changes });
  });
  for (const action of ["check-in", "check-out"] as const)
    app.post(`/api/attendance/${action}`, requireRole(), async (req, res) => {
      const result = await mutation(req, action, (db) =>
        recordAttendance(
          db,
          req.identity!,
          action,
          req.body,
          req.get("idempotency-key")!,
        ),
      );
      res.json(result);
    });
  app.post("/api/corrections", requireRole(), async (req, res) => {
    res.json(
      await mutation(req, "request-correction", async (db) => {
        const memberId = req.identity!.member_id;
        const sessionId = req.body.sessionId ? id(req.body.sessionId) : null;
        let s;
        if (sessionId) {
          s = (
            await db.query(
              "SELECT * FROM attendance WHERE id=$1 AND member_id=$2",
              [sessionId, memberId],
            )
          ).rows[0];
          if (!s)
            throw new AppError(
              "FORBIDDEN",
              "That session is not available to your account.",
              403,
            );
        }
        const proposed = {
          startAt: instant(
            req.body.startAt,
            (await settings(db)).value.timezone,
          ),
          endAt: instant(req.body.endAt, (await settings(db)).value.timezone),
          category: String(
            req.body.category || s?.category || "Team work",
          ).slice(0, 100),
        };
        if (
          proposed.endAt <= proposed.startAt ||
          +new Date(proposed.endAt) > Date.now()
        )
          throw new AppError(
            "INVALID_RANGE",
            "Provide a valid past session with checkout after check-in.",
          );
        const row = (
          await db.query(
            "INSERT INTO corrections(member_id,attendance_id,expected_version,proposed,reason) VALUES($1,$2,$3,$4,$5) RETURNING *",
            [
              memberId,
              sessionId,
              s?.version,
              proposed,
              reason(req.body.reason),
            ],
          )
        ).rows[0];
        await db.query(
          "INSERT INTO notifications(title,body,dedupe) VALUES('New correction request','A member submitted attendance for staff review.',$1)",
          [`request:${row.id}`],
        );
        return row;
      }),
    );
  });
  app.post("/api/me/preferences", requireRole(), async (req, res) => {
    res.json(
      await mutation(req, "preferences", async (db) => {
        const prefs = z
          .object({
            compact: z.boolean().optional(),
            leaderboardOptIn: z.boolean().optional(),
          })
          .parse(req.body);
        await db.query(
          "UPDATE members SET preferences=$1,version=version+1 WHERE id=$2",
          [prefs, req.identity!.member_id],
        );
        return { ok: true };
      }),
    );
  });
  app.post("/api/notifications/:id/read", requireRole(), async (req, res) => {
    res.json(
      await mutation(req, "read-notification", async (db) => {
        await db.query(
          "UPDATE notifications SET read_at=now() WHERE id=$1 AND member_id=$2",
          [id(req.params.id), req.identity!.member_id],
        );
        return { ok: true };
      }),
    );
  });
  app.get("/api/presence", staff, async (_req, res) =>
    res.json(await presence()),
  );
  app.get("/api/dashboard", staff, async (req, res) => {
    const cfg = (await settings()).value,
      now = DateTime.now().setZone(cfg.timezone),
      filters = req.query as Filters;
    const from = filters.from || now.toISODate()!,
      to = filters.to || now.toISODate()!;
    const [metrics, live] = await Promise.all([
      report({ ...filters, from, to }),
      presence(),
    ]);
    const queue = (
      await pool.query(
        "SELECT c.*,m.first_name,m.last_name FROM corrections c JOIN members m ON m.id=c.member_id WHERE c.state='pending' ORDER BY c.created_at",
      )
    ).rows;
    const review = (
      await pool.query(
        "SELECT count(*) FROM attendance WHERE state='review' OR (state='active' AND end_at IS NULL AND start_at<now()-$1*interval '1 hour')",
        [cfg.reviewHours],
      )
    ).rows[0].count;
    const activity = (
      await pool.query(
        "SELECT a.id,a.operation,a.target,a.created_at,m.first_name,m.last_name FROM audit a LEFT JOIN users u ON u.id=a.actor_id LEFT JOIN members m ON m.id=u.member_id ORDER BY a.id DESC LIMIT 12",
      )
    ).rows;
    const upcoming = (
      await pool.query(
        "SELECT * FROM meetings WHERE NOT cancelled AND end_at>now() ORDER BY start_at LIMIT 4",
      )
    ).rows;
    const week = await report({
      from: now
        .minus({ days: (now.weekday - cfg.weekStart + 7) % 7 })
        .toISODate()!,
      to: now.toISODate()!,
    });
    res.json({
      metrics,
      live,
      queue,
      reviewCount: Number(review) + queue.length,
      activity,
      upcoming,
      weekUnique: week.uniqueParticipants,
    });
  });
  app.get("/api/reports", staff, async (req, res) => {
    const current = await report(req.query as Filters);
    const start = +new Date(current.period.start),
      length = +new Date(current.period.end) - start;
    const previous = await report({
      ...req.query,
      from: DateTime.fromMillis(start - length, {
        zone: current.period.zone,
      }).toISODate()!,
      to: DateTime.fromMillis(start - 1, {
        zone: current.period.zone,
      }).toISODate()!,
    } as Filters);
    const quality = (
      await pool.query(
        `SELECT count(*) FILTER(WHERE state='review') AS reviews,count(*) AS all_sessions FROM attendance WHERE start_at>=$1 AND start_at<$2`,
        [current.period.start, current.period.end],
      )
    ).rows[0];
    const aging = (
      await pool.query(
        "SELECT count(*) AS count,COALESCE(max(extract(epoch FROM(now()-created_at)))/86400,0) AS oldest_days FROM corrections WHERE state='pending'",
      )
    ).rows[0];
    const turnout = (
      await pool.query(
        `SELECT m.id,m.title,m.start_at,m.required,m.capacity,(SELECT count(*) FROM rsvps r WHERE r.meeting_id=m.id AND r.response='going') AS expected,(SELECT count(DISTINCT a.member_id) FROM attendance a WHERE a.meeting_id=m.id AND a.state='active') AS actual FROM meetings m WHERE m.start_at>=$1 AND m.start_at<$2 AND NOT m.cancelled ORDER BY m.start_at`,
        [current.period.start, current.period.end],
      )
    ).rows;
    res.json({
      ...current,
      previous: {
        recordedSeconds: previous.recordedSeconds,
        creditedSeconds: previous.creditedSeconds,
        uniqueParticipants: previous.uniqueParticipants,
        period: previous.period,
      },
      quality,
      aging,
      turnout,
    });
  });
  app.get("/api/leaderboard", requireRole(), async (req, res) => {
    const cfg = (await settings()).value;
    if (req.identity!.role === "member" && !cfg.memberLeaderboard)
      throw new AppError("FORBIDDEN", "Leaderboards are staff-only.", 403);
    const r = await report(req.query as Filters);
    if (req.identity!.role === "member") {
      const visible = new Set(
        (
          await pool.query(
            "SELECT id FROM members WHERE preferences->>'leaderboardOptIn'='true'",
          )
        ).rows.map((m) => m.id),
      );
      r.leaderboard = r.leaderboard.filter((m) => visible.has(m.id));
    }
    res.json(r.leaderboard);
  });
  app.get("/api/members", staff, async (req, res) => {
    const search = String(req.query.search || "");
    const members = (
      await pool.query(
        `SELECT m.*,u.id AS user_id,u.role,u.username,u.email AS account_email,(SELECT count(*) FROM invitations i WHERE i.member_id=m.id AND i.redeemed_at IS NULL AND i.expires_at>now()) AS active_invitations FROM members m LEFT JOIN users u ON u.member_id=m.id WHERE concat_ws(' ',m.member_code,m.first_name,m.last_name,m.preferred_name,u.username) ILIKE $1 ORDER BY m.active DESC,m.last_name LIMIT 1000`,
        [`%${search}%`],
      )
    ).rows;
    res.json(members);
  });
  app.get("/api/members/:id", staff, async (req, res) => {
    const mid = id(req.params.id);
    const m = (
      await pool.query(
        "SELECT m.*,u.role,u.username,u.email AS account_email,u.id AS user_id FROM members m LEFT JOIN users u ON u.member_id=m.id WHERE m.id=$1",
        [mid],
      )
    ).rows[0];
    if (!m) throw new AppError("NOT_FOUND", "Member not found.", 404);
    const cfg = (await settings()).value;
    const totals = await report({
      memberId: mid,
      from: cfg.seasonStart,
      to: cfg.seasonEnd,
    });
    const changes = (
      await pool.query(
        "SELECT * FROM audit WHERE target=$1 OR target IN(SELECT id::text FROM attendance WHERE member_id=$1::uuid) ORDER BY id DESC LIMIT 100",
        [mid],
      )
    ).rows;
    const requests = (
      await pool.query(
        "SELECT * FROM corrections WHERE member_id=$1 ORDER BY created_at DESC",
        [mid],
      )
    ).rows;
    res.json({
      member: m,
      totals,
      audit: changes,
      requests,
      goals: await getGoals(mid, m.subteams),
    });
  });
  const memberSchema = z.object({
    memberCode: z.string().min(1).max(40),
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
    preferredName: z.string().max(100).default(""),
    email: z.union([z.email(), z.literal("")]).optional(),
    kind: z.enum(["student", "mentor"]).default("student"),
    graduationYear: z.number().int().min(2000).max(2100).nullable().optional(),
    subteams: z.array(z.string().max(80)).max(20).default([]),
    season: z.string().min(1).max(50),
    approval: z.enum(["pending", "approved"]).default("approved"),
    active: z.boolean().default(true),
    version: z.number().optional(),
    reason: z.string(),
  });
  app.post("/api/members", admin, async (req, res) => {
    res.json(
      await mutation(req, "create-member", async (db) => {
        const b = memberSchema.parse(req.body);
        const why = reason(b.reason);
        const row = (
          await db.query(
            "INSERT INTO members(member_code,first_name,last_name,preferred_name,email,kind,graduation_year,subteams,season,approval,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
            [
              b.memberCode,
              b.firstName,
              b.lastName,
              b.preferredName,
              b.email?.toLowerCase() || null,
              b.kind,
              b.graduationYear || null,
              b.subteams,
              b.season,
              b.approval,
              b.active,
            ],
          )
        ).rows[0];
        await audit(
          db,
          req.identity!.id,
          "create-member",
          row.id,
          null,
          row,
          why,
          req.get("idempotency-key")!,
        );
        return row;
      }),
    );
  });
  app.post("/api/members/:id", admin, async (req, res) => {
    res.json(
      await mutation(req, "update-member", async (db) => {
        const b = memberSchema.parse(req.body),
          why = reason(b.reason),
          mid = id(req.params.id);
        await db.query("SELECT pg_advisory_xact_lock(7503002)");
        const before = await lockMember(db, mid);
        if (before.version !== b.version)
          throw new AppError(
            "CONFLICT",
            "Member changed. Reload before saving.",
            409,
          );
        if (!b.active) {
          const open = (
            await db.query(
              "SELECT 1 FROM attendance WHERE member_id=$1 AND end_at IS NULL AND state<>'void'",
              [mid],
            )
          ).rowCount;
          if (open)
            throw new AppError(
              "OPEN_SESSION",
              "Resolve or explicitly void the open session before archiving this member.",
            );
          await protectLastAdmin(db, mid);
        }
        const linked = (
          await db.query("SELECT * FROM users WHERE member_id=$1", [mid])
        ).rows[0];
        if (linked && b.email?.toLowerCase() !== before.email?.toLowerCase())
          throw new AppError(
            "ACCOUNT_LINKED",
            "Linked account emails cannot be changed by roster editing. Use a controlled recovery workflow.",
          );
        const row = (
          await db.query(
            "UPDATE members SET member_code=$1,first_name=$2,last_name=$3,preferred_name=$4,email=$5,kind=$6,graduation_year=$7,subteams=$8,season=$9,approval=$10,active=$11,version=version+1 WHERE id=$12 RETURNING *",
            [
              b.memberCode,
              b.firstName,
              b.lastName,
              b.preferredName,
              b.email?.toLowerCase() || null,
              b.kind,
              b.graduationYear || null,
              b.subteams,
              b.season,
              b.approval,
              b.active,
              mid,
            ],
          )
        ).rows[0];
        if (!b.active && linked) await revokeUser(db, linked.id);
        await audit(
          db,
          req.identity!.id,
          "update-member",
          mid,
          before,
          row,
          why,
          req.get("idempotency-key")!,
        );
        return row;
      }),
    );
  });
  app.post("/api/members/actions/bulk-subteams", admin, async (req, res) => {
    res.json(
      await mutation(req, "bulk-subteams", async (db) => {
        const ids = z.array(uuid).min(1).max(200).parse(req.body.ids),
          subteams = z
            .array(z.string().max(80))
            .max(20)
            .parse(req.body.subteams);
        const why = reason(req.body.reason);
        for (const mid of [...ids].sort()) {
          const before = await lockMember(db, mid);
          await db.query(
            "UPDATE members SET subteams=$1,version=version+1 WHERE id=$2",
            [subteams, mid],
          );
          await audit(
            db,
            req.identity!.id,
            "assign-subteams",
            mid,
            before,
            { subteams },
            why,
            req.get("idempotency-key")!,
          );
        }
        return { updated: ids.length };
      }),
    );
  });
  app.post("/api/staff/:id/role", admin, async (req, res) => {
    res.json(
      await mutation(req, "staff-role", async (db) => {
        await db.query("SELECT pg_advisory_xact_lock(7503002)");
        const uid = id(req.params.id),
          role = z.enum(["member", "staff", "admin"]).parse(req.body.role);
        const u = (
          await db.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [uid])
        ).rows[0];
        if (!u) throw new AppError("NOT_FOUND", "Account not found.", 404);
        if (u.role === "admin" && role !== "admin")
          await protectLastAdmin(db, u.member_id);
        await db.query("UPDATE users SET role=$1 WHERE id=$2", [role, uid]);
        await revokeUser(db, uid);
        await audit(
          db,
          req.identity!.id,
          "change-role",
          u.member_id,
          { role: u.role },
          { role },
          reason(req.body.reason),
          req.get("idempotency-key")!,
        );
        return { ok: true };
      }),
    );
  });
  app.post("/api/members/:id/invite", admin, async (req, res) => {
    res.json(
      await mutation(req, "invite-member", async (db) => {
        const m = await lockMember(db, id(req.params.id));
        if (!m.email || !m.active)
          throw new AppError(
            "INVALID_MEMBER",
            "An active member with an email is required.",
          );
        const purpose = z
          .enum(["invite", "recovery"])
          .parse(req.body.purpose || "invite");
        const exists = (
          await db.query("SELECT 1 FROM users WHERE member_id=$1", [m.id])
        ).rowCount;
        if (purpose === "invite" && exists)
          throw new AppError(
            "DUPLICATE_ACCOUNT",
            "This member already has an account. Use recovery.",
          );
        if (purpose === "recovery" && !exists)
          throw new AppError(
            "NOT_FOUND",
            "Create an invitation for this member first.",
          );
        const t = token();
        await db.query(
          "UPDATE invitations SET expires_at=now() WHERE member_id=$1 AND redeemed_at IS NULL",
          [m.id],
        );
        await db.query(
          "INSERT INTO invitations(member_id,token_hash,purpose,expires_at,created_by) VALUES($1,$2,$3,now()+interval '48 hours',$4)",
          [m.id, hashToken(t), purpose, req.identity!.id],
        );
        await audit(
          db,
          req.identity!.id,
          `issue-${purpose}`,
          m.id,
          null,
          { expiresInHours: 48 },
          reason(req.body.reason),
          req.get("idempotency-key")!,
        );
        return {
          url: `${config.appUrl}/redeem#${t}`,
          purpose,
          delivery:
            "Copy and deliver this one-use link to the intended member through a trusted channel. No email has been sent.",
        };
      }),
    );
  });
  app.post("/api/admin/attendance", staff, async (req, res) =>
    res.json(
      await mutation(req, "historical-session", (db) =>
        correctSession(
          db,
          req.identity!,
          null,
          req.body,
          req.get("idempotency-key")!,
        ),
      ),
    ),
  );
  app.post("/api/admin/attendance/:id", staff, async (req, res) => {
    if (
      ["void", "restore"].includes(req.body.action) &&
      req.identity!.role !== "admin"
    )
      throw new AppError(
        "FORBIDDEN",
        "Only administrators can void or restore sessions.",
        403,
      );
    res.json(
      await mutation(req, "correct-session", (db) =>
        correctSession(
          db,
          req.identity!,
          id(req.params.id),
          req.body,
          req.get("idempotency-key")!,
        ),
      ),
    );
  });
  app.post("/api/admin/attendance/actions/bulk", admin, async (req, res) => {
    const items = z
      .array(
        z.object({
          id: uuid,
          version: z.number(),
          action: z.enum(["void", "restore"]),
          startAt: z.string(),
          endAt: z.string().nullable(),
          reason: z.string(),
        }),
      )
      .max(100)
      .parse(req.body.items);
    const results = [];
    for (const item of items) {
      try {
        results.push({
          id: item.id,
          ok: true,
          value: await mutate(
            req.identity!.id,
            `${req.get("idempotency-key")}:${item.id}`,
            "bulk-session",
            item,
            (db) =>
              correctSession(
                db,
                req.identity!,
                item.id,
                item,
                `${req.get("idempotency-key")}:${item.id}`,
              ),
          ),
        });
      } catch (e) {
        results.push({
          id: item.id,
          ok: false,
          error: e instanceof Error ? e.message : "Failed",
        });
      }
    }
    res.json(results);
  });
  app.get("/api/adjustments", staff, async (req, res) => {
    const p = range(
      req.query.from,
      req.query.to,
      (await settings()).value.timezone,
    );
    res.json(
      (
        await pool.query(
          "SELECT a.*,m.first_name,m.last_name FROM adjustments a JOIN members m ON m.id=a.member_id WHERE a.effective_at>=$1 AND a.effective_at<$2 ORDER BY a.effective_at DESC LIMIT 1000",
          [p.start, p.end],
        )
      ).rows,
    );
  });
  app.post("/api/adjustments", staff, async (req, res) =>
    res.json(
      await mutation(req, "adjust-credit", (db) =>
        adjustment(db, req.identity!, req.body, req.get("idempotency-key")!),
      ),
    ),
  );
  app.post("/api/adjustments/:id/void", admin, async (req, res) => {
    res.json(
      await mutation(req, "void-adjustment", async (db) => {
        const a = (
          await db.query("SELECT * FROM adjustments WHERE id=$1 FOR UPDATE", [
            id(req.params.id),
          ])
        ).rows[0];
        if (!a) throw new AppError("NOT_FOUND", "Adjustment not found.", 404);
        await lockMember(db, a.member_id);
        if (a.version !== req.body.version)
          throw new AppError("CONFLICT", "Adjustment changed. Reload.", 409);
        await db.query(
          "UPDATE adjustments SET voided=true,version=version+1 WHERE id=$1",
          [a.id],
        );
        await audit(
          db,
          req.identity!.id,
          "void-adjustment",
          a.id,
          a,
          { voided: true },
          reason(req.body.reason),
          req.get("idempotency-key")!,
        );
        return { ok: true };
      }),
    );
  });
  app.get("/api/corrections", staff, async (_req, res) =>
    res.json(
      (
        await pool.query(
          "SELECT c.*,m.first_name,m.last_name FROM corrections c JOIN members m ON m.id=c.member_id ORDER BY c.state='pending' DESC,c.created_at DESC LIMIT 500",
        )
      ).rows,
    ),
  );
  app.post("/api/corrections/:id/review", staff, async (req, res) => {
    res.json(
      await mutation(req, "review-correction", async (db) => {
        const c = (
          await db.query("SELECT * FROM corrections WHERE id=$1 FOR UPDATE", [
            id(req.params.id),
          ])
        ).rows[0];
        if (!c) throw new AppError("NOT_FOUND", "Request not found.", 404);
        if (c.member_id === req.identity!.member_id)
          throw new AppError(
            "FORBIDDEN",
            "You cannot review your own request.",
            403,
          );
        if (c.state !== "pending")
          throw new AppError(
            "CONFLICT",
            "This request was already reviewed.",
            409,
          );
        const decision = z
            .enum(["approved", "rejected"])
            .parse(req.body.decision),
          response = reason(req.body.response);
        if (decision === "approved")
          await correctSession(
            db,
            req.identity!,
            c.attendance_id,
            {
              ...c.proposed,
              memberId: c.member_id,
              version: c.expected_version,
              reason: `Approved request: ${response}`,
            },
            req.get("idempotency-key")!,
          );
        await db.query(
          "UPDATE corrections SET state=$1,response=$2,reviewer_id=$3,reviewed_at=now() WHERE id=$4",
          [decision, response, req.identity!.id, c.id],
        );
        await audit(
          db,
          req.identity!.id,
          "review-request",
          c.id,
          c,
          { state: decision, response },
          response,
          req.get("idempotency-key")!,
        );
        await db.query(
          "INSERT INTO notifications(member_id,title,body,dedupe) VALUES($1,$2,$3,$4)",
          [c.member_id, `Correction ${decision}`, response, `decision:${c.id}`],
        );
        return { ok: true };
      }),
    );
  });
  app.get("/api/calendar", requireRole(), async (req, res) => {
    const cfg = (await settings()).value,
      p = range(req.query.from, req.query.to, cfg.timezone);
    let where = "m.start_at<$2 AND m.end_at>$1";
    const values: any[] = [p.start, p.end, req.identity!.member_id];
    if (req.identity!.role === "member") {
      values.push(req.identity!.subteams);
      where += " AND (cardinality(m.subteams)=0 OR m.subteams && $4::text[])";
    }
    const rows = (
      await pool.query(
        `SELECT m.*,r.response AS my_rsvp,(SELECT count(*) FROM rsvps rr WHERE rr.meeting_id=m.id AND rr.response='going') AS going,(SELECT count(DISTINCT a.member_id) FROM attendance a WHERE a.meeting_id=m.id AND a.state='active') AS actual FROM meetings m LEFT JOIN rsvps r ON r.meeting_id=m.id AND r.member_id=$3 WHERE ${where} ORDER BY m.start_at`,
        values,
      )
    ).rows;
    res.json(rows);
  });
  app.post("/api/meetings", admin, async (req, res) =>
    res.json(
      await mutation(req, "create-meetings", (db) =>
        createMeetings(
          db,
          req.identity!,
          req.body,
          req.get("idempotency-key")!,
        ),
      ),
    ),
  );
  app.post("/api/meetings/:id", admin, async (req, res) => {
    res.json(
      await mutation(req, "edit-meeting", async (db) => {
        const before = (
          await db.query("SELECT * FROM meetings WHERE id=$1 FOR UPDATE", [
            id(req.params.id),
          ])
        ).rows[0];
        if (!before) throw new AppError("NOT_FOUND", "Meeting not found.", 404);
        if (before.version !== req.body.version)
          throw new AppError("CONFLICT", "Meeting changed. Reload.", 409);
        const why = reason(req.body.reason);
        const future = req.body.scope === "future" && before.series_id;
        const start = req.body.startAt
            ? instant(req.body.startAt, before.timezone)
            : before.start_at.toISOString(),
          end = req.body.endAt
            ? instant(req.body.endAt, before.timezone)
            : before.end_at.toISOString();
        if (end <= start)
          throw new AppError("INVALID_RANGE", "Meeting end must follow start.");
        if (future && (req.body.startAt || req.body.endAt))
          throw new AppError(
            "RECURRENCE_TIME_EDIT",
            "Edit this occurrence to change its time. For a new future pattern, cancel future occurrences and create a new series.",
          );
        const rows = (
          await db.query(
            `UPDATE meetings SET title=$1,notes=$2,cancelled=$3,start_at=CASE WHEN id=$4 THEN $5 ELSE start_at END,end_at=CASE WHEN id=$4 THEN $6 ELSE end_at END,version=version+1 WHERE ${future ? "series_id=$7 AND start_at>=$8" : "id=$4"} RETURNING *`,
            future
              ? [
                  req.body.title || before.title,
                  req.body.notes ?? before.notes,
                  req.body.cancelled ?? before.cancelled,
                  before.id,
                  start,
                  end,
                  before.series_id,
                  before.start_at,
                ]
              : [
                  req.body.title || before.title,
                  req.body.notes ?? before.notes,
                  req.body.cancelled ?? before.cancelled,
                  before.id,
                  start,
                  end,
                ],
          )
        ).rows;
        await audit(
          db,
          req.identity!.id,
          "edit-meeting",
          before.id,
          before,
          rows,
          why,
          req.get("idempotency-key")!,
        );
        for (const m of rows)
          await db.query(
            "INSERT INTO notifications(member_id,title,body,dedupe) SELECT member_id,'Meeting changed',$1,$2||member_id FROM rsvps WHERE meeting_id=$3 ON CONFLICT DO NOTHING",
            [m.title, `change:${m.id}:${m.version}:`, m.id],
          );
        return rows;
      }),
    );
  });
  app.post("/api/meetings/:id/rsvp", requireRole(), async (req, res) => {
    res.json(
      await mutation(req, "rsvp", async (db) => {
        const mid = id(req.params.id);
        const m = (
          await db.query("SELECT * FROM meetings WHERE id=$1 FOR UPDATE", [mid])
        ).rows[0];
        if (!m || m.cancelled)
          throw new AppError("NOT_FOUND", "Meeting unavailable.", 404);
        if (
          m.subteams.length &&
          !m.subteams.some((t: string) => req.identity!.subteams.includes(t))
        )
          throw new AppError(
            "FORBIDDEN",
            "This meeting has a restricted audience.",
            403,
          );
        const response = z
          .enum(["going", "maybe", "not_going"])
          .parse(req.body.response);
        const plannedStart = req.body.plannedStart
            ? instant(req.body.plannedStart, m.timezone)
            : null,
          plannedEnd = req.body.plannedEnd
            ? instant(req.body.plannedEnd, m.timezone)
            : null;
        if (
          plannedStart &&
          plannedEnd &&
          (plannedEnd <= plannedStart ||
            plannedStart < m.start_at.toISOString() ||
            plannedEnd > m.end_at.toISOString())
        )
          throw new AppError(
            "INVALID_RANGE",
            "Planned attendance must fit the meeting.",
          );
        const count = Number(
          (
            await db.query(
              "SELECT count(*) FROM rsvps WHERE meeting_id=$1 AND response='going' AND member_id<>$2",
              [mid, req.identity!.member_id],
            )
          ).rows[0].count,
        );
        if (response === "going" && m.capacity && count >= m.capacity)
          throw new AppError(
            "CAPACITY",
            "This meeting has reached its RSVP capacity.",
          );
        await db.query(
          "INSERT INTO rsvps(meeting_id,member_id,response,planned_start,planned_end) VALUES($1,$2,$3,$4,$5) ON CONFLICT(meeting_id,member_id) DO UPDATE SET response=$3,planned_start=$4,planned_end=$5",
          [mid, req.identity!.member_id, response, plannedStart, plannedEnd],
        );
        return { ok: true };
      }),
    );
  });
  app.get("/api/calendar.ics", requireRole(), async (req, res) => {
    const cfg = (await settings()).value,
      p = range(req.query.from, req.query.to, cfg.timezone);
    const rows = (
      await pool.query(
        "SELECT * FROM meetings WHERE start_at>=$1 AND start_at<$2 AND NOT cancelled AND (cardinality(subteams)=0 OR subteams && $3::text[]) ORDER BY start_at",
        [p.start, p.end, req.identity!.subteams],
      )
    ).rows;
    const esc = (s: string) =>
      s
        .replaceAll("\\", "\\\\")
        .replaceAll("\n", "\\n")
        .replaceAll(",", "\\,")
        .replaceAll(";", "\\;")
        .replaceAll("\r", "");
    const stamp = (s: Date) =>
      DateTime.fromJSDate(s).toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");
    res
      .type("text/calendar")
      .attachment("radicubs-calendar.ics")
      .send(
        [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "PRODID:-//Radicubs//Attendance//EN",
          ...rows.flatMap((m) => [
            "BEGIN:VEVENT",
            `UID:${m.id}@radicubs`,
            `DTSTAMP:${stamp(new Date())}`,
            `DTSTART:${stamp(m.start_at)}`,
            `DTEND:${stamp(m.end_at)}`,
            `SUMMARY:${esc(m.title)}`,
            `LOCATION:${esc(m.room)}`,
            "END:VEVENT",
          ]),
          "END:VCALENDAR",
        ].join("\r\n"),
      );
  });
  app.get("/api/goals", requireRole(), async (req, res) =>
    res.json(
      await getGoals(
        req.identity!.role === "member" ? req.identity!.member_id : undefined,
        req.identity!.subteams,
      ),
    ),
  );
  app.post("/api/goals/:id", admin, async (req, res) => {
    res.json(
      await mutation(req, "edit-goal", async (db) => {
        const gid = id(req.params.id);
        const before = (
          await db.query("SELECT * FROM goals WHERE id=$1 FOR UPDATE", [gid])
        ).rows[0];
        if (!before) throw new AppError("NOT_FOUND", "Goal not found.", 404);
        const target = z
            .number()
            .positive()
            .max(10000)
            .parse(req.body.targetHours),
          threshold = z.number().min(0).max(100).parse(req.body.threshold);
        const end = instant(
          req.body.endAt,
          (await settings(db)).value.timezone,
        );
        if (end <= before.start_at.toISOString())
          throw new AppError(
            "INVALID_RANGE",
            "Deadline must follow the start date.",
          );
        const after = (
          await db.query(
            "UPDATE goals SET title=$1,target_hours=$2,end_at=$3,threshold=$4 WHERE id=$5 RETURNING *",
            [
              z.string().min(1).max(100).parse(req.body.title),
              target,
              end,
              threshold,
              gid,
            ],
          )
        ).rows[0];
        await audit(
          db,
          req.identity!.id,
          "edit-goal",
          gid,
          before,
          after,
          reason(req.body.reason),
          req.get("idempotency-key")!,
        );
        return after;
      }),
    );
  });
  app.post("/api/goals", admin, async (req, res) => {
    res.json(
      await mutation(req, "create-goal", async (db) => {
        const b = z
          .object({
            title: z.string().min(1).max(100),
            memberId: uuid.nullable().optional(),
            subteam: z.string().nullable().optional(),
            targetHours: z.number().positive().max(10000),
            startAt: z.string(),
            endAt: z.string(),
            season: z.string().min(1),
            threshold: z.number().min(0).max(100).default(80),
            reason: z.string(),
          })
          .parse(req.body);
        const row = (
          await db.query(
            "INSERT INTO goals(title,member_id,subteam,target_hours,start_at,end_at,season,threshold) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
            [
              b.title,
              b.memberId || null,
              b.subteam || null,
              b.targetHours,
              instant(b.startAt, (await settings(db)).value.timezone),
              instant(b.endAt, (await settings(db)).value.timezone),
              b.season,
              b.threshold,
            ],
          )
        ).rows[0];
        await audit(
          db,
          req.identity!.id,
          "create-goal",
          row.id,
          null,
          row,
          reason(b.reason),
          req.get("idempotency-key")!,
        );
        return row;
      }),
    );
  });
  app.get("/api/audit", staff, async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    res.json(
      (
        await pool.query(
          "SELECT a.*,m.first_name,m.last_name FROM audit a LEFT JOIN users u ON u.id=a.actor_id LEFT JOIN members m ON m.id=u.member_id ORDER BY a.id DESC LIMIT 50 OFFSET $1",
          [(page - 1) * 50],
        )
      ).rows,
    );
  });
  app.get("/api/settings", admin, async (_req, res) =>
    res.json({ ...(await settings()), publicUrl: validPublicUrl() }),
  );
  app.post("/api/settings", admin, async (req, res) => {
    res.json(
      await mutation(req, "settings", async (db) => {
        const before = await settings(db);
        if (before.version !== req.body.version)
          throw new AppError("CONFLICT", "Settings changed. Reload.", 409);
        const value = z
          .object({
            teamName: z.string().min(1).max(100),
            timezone: z
              .string()
              .refine((s) => DateTime.now().setZone(s).isValid),
            weekStart: z.number().int().min(1).max(7),
            season: z.string().min(1).max(50),
            seasonStart: z.iso.date(),
            seasonEnd: z.iso.date(),
            subteams: z.array(z.string().min(1).max(80)).max(30),
            reviewHours: z.number().min(1).max(24),
            sessionDays: z.number().int().min(1).max(400),
            allowUnscheduled: z.boolean(),
            roomCodeRequired: z.boolean(),
            displayNames: z.boolean(),
            memberLeaderboard: z.boolean(),
            retentionDays: z.number().int().min(30).max(3650),
            lateMinutes: z.number().min(0).max(180),
            notifications: z.boolean(),
          })
          .parse(req.body.value);
        if (value.seasonEnd <= value.seasonStart)
          throw new AppError(
            "INVALID_RANGE",
            "Season end must follow its start.",
          );
        await db.query(
          "UPDATE settings SET value=$1,version=version+1 WHERE id=1",
          [value],
        );
        await audit(
          db,
          req.identity!.id,
          "settings",
          "settings",
          before.value,
          value,
          reason(req.body.reason),
          req.get("idempotency-key")!,
        );
        return { ok: true };
      }),
    );
  });
  app.post("/api/display/credentials", admin, async (req, res) => {
    res.json(
      await mutation(req, "create-display", async (db) => {
        const t = token();
        const row = (
          await db.query(
            "INSERT INTO display_credentials(label,token_hash,expires_at) VALUES($1,$2,now()+interval '30 days') RETURNING id,label,expires_at",
            [
              String(req.body.label || "Room computer").slice(0, 100),
              hashToken(t),
            ],
          )
        ).rows[0];
        return { ...row, token: t };
      }),
    );
  });
  app.get("/api/display/credentials", admin, async (_req, res) =>
    res.json(
      (
        await pool.query(
          "SELECT id,label,expires_at,revoked_at FROM display_credentials ORDER BY created_at DESC",
        )
      ).rows,
    ),
  );
  app.post("/api/display/credentials/:id/revoke", admin, async (req, res) =>
    res.json(
      await mutation(req, "revoke-display", async (db) => {
        await db.query(
          "UPDATE display_credentials SET revoked_at=now() WHERE id=$1",
          [id(req.params.id)],
        );
        return { ok: true };
      }),
    ),
  );
  app.post("/api/display/connect", async (req, res) => {
    await rateLimit(`display:${req.ip}`, 10, 900);
    const credential = (
      await pool.query(
        "SELECT id FROM display_credentials WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>now()",
        [hashToken(String(req.body.token || ""))],
      )
    ).rows[0];
    if (!credential)
      throw new AppError(
        "FORBIDDEN",
        "Invalid or expired display credential.",
        403,
      );
    req.session.displayId = credential.id;
    res.json({ ok: true });
  });
  app.get("/api/display", async (req, res) => {
    const cfg = (await settings()).value;
    let authorized = false;
    if (req.session.displayId)
      authorized = !!(
        await pool.query(
          "SELECT 1 FROM display_credentials WHERE id=$1 AND revoked_at IS NULL AND expires_at>now()",
          [req.session.displayId],
        )
      ).rowCount;
    const live = await presence(),
      meetings = (
        await pool.query(
          "SELECT id,title,start_at,end_at,room FROM meetings WHERE NOT cancelled AND end_at>now() ORDER BY start_at LIMIT 5",
        )
      ).rows;
    res.json({
      now: new Date().toISOString(),
      count: live.confirmedCount,
      uncertain: live.sessions.filter((s) => s.stale).length,
      meetings,
      names:
        authorized && cfg.displayNames
          ? live.sessions
              .filter((s) => !s.stale)
              .map((s) => `${s.first_name} ${s.last_name[0]}.`)
          : [],
      authorized,
      codeRequired: cfg.roomCodeRequired,
    });
  });
  app.post("/api/display/room-code", async (req, res) => {
    const authorized =
      req.identity?.role === "admin" ||
      (req.session.displayId &&
        !!(
          await pool.query(
            "SELECT 1 FROM display_credentials WHERE id=$1 AND revoked_at IS NULL AND expires_at>now()",
            [req.session.displayId],
          )
        ).rowCount);
    if (!authorized)
      throw new AppError(
        "FORBIDDEN",
        "Connect a scoped room-display credential first.",
        403,
      );
    await rateLimit(`room-code:${req.sessionID}`, 3, 60);
    const code = String(randomInt(100000, 1000000));
    await pool.query(
      "INSERT INTO room_codes(id,code_hash,expires_at) VALUES(1,$1,now()+interval '90 seconds') ON CONFLICT(id) DO UPDATE SET code_hash=$1,expires_at=now()+interval '90 seconds'",
      [hashToken(code)],
    );
    res.json({ code, expiresAt: new Date(Date.now() + 90000).toISOString() });
  });
  app.get("/api/tag/qr", admin, async (_req, res) => {
    const url = validPublicUrl();
    if (!url)
      throw new AppError(
        "HOST_NOT_CONFIGURED",
        "Configure a real PUBLIC_URL using your production HTTPS domain first.",
      );
    res
      .type("image/svg+xml")
      .attachment("radicubs-entry-qr.svg")
      .send(
        await QRCode.toString(`${url}/tap/room`, {
          type: "svg",
          errorCorrectionLevel: "M",
          margin: 4,
        }),
      );
  });
  app.get("/api/imports/template", admin, (req, res) => {
    const attendance = req.query.kind === "attendance";
    res
      .type("text/csv")
      .attachment(
        attendance ? "attendance-template.csv" : "roster-template.csv",
      )
      .send(
        attendance
          ? "member_code,start_at,end_at,category\r\n"
          : "member_code,first_name,last_name,email,subteams,kind,season\r\n",
      );
  });
  app.post("/api/imports/preview", admin, async (req, res) =>
    res.json(await previewImport(req.body)),
  );
  app.post("/api/imports/commit", admin, async (req, res) =>
    res.json(
      await mutation(req, "import-batch", (db) =>
        commitImport(db, req.identity!, req.body, req.get("idempotency-key")!),
      ),
    ),
  );
  app.get("/api/exports/:kind", staff, async (req, res) => {
    const kind = String(req.params.kind);
    if (kind === "roster" && req.identity!.role !== "admin")
      throw new AppError(
        "FORBIDDEN",
        "Roster export requires admin access.",
        403,
      );
    const anonymous = req.query.anonymous === "true";
    const filters = req.query as Filters;
    if (
      !["attendance", "totals", "adjustments", "roster", "meetings"].includes(
        kind,
      )
    )
      throw new AppError("NOT_FOUND", "Export not found.", 404);
    res.type("text/csv").attachment(`radicubs-${kind}.csv`);
    const meta = [
      "timezone",
      (await settings()).value.timezone,
      "generated",
      new Date().toISOString(),
      "from",
      filters.from || "current week",
      "through",
      filters.to || "today",
      "anonymous",
      anonymous,
    ];
    res.write(csvRow(meta));
    if (kind === "roster") {
      res.write(
        csvRow(
          anonymous
            ? ["member_code", "kind", "subteams", "active", "season"]
            : [
                "member_code",
                "first_name",
                "last_name",
                "email",
                "kind",
                "subteams",
                "active",
                "season",
              ],
        ),
      );
      let offset = 0;
      for (;;) {
        const rows = (
          await pool.query(
            "SELECT * FROM members ORDER BY member_code LIMIT 500 OFFSET $1",
            [offset],
          )
        ).rows;
        if (!rows.length) break;
        for (const m of rows)
          res.write(
            csvRow(
              anonymous
                ? [
                    m.member_code,
                    m.kind,
                    m.subteams.join(";"),
                    m.active,
                    m.season,
                  ]
                : [
                    m.member_code,
                    m.first_name,
                    m.last_name,
                    m.email,
                    m.kind,
                    m.subteams.join(";"),
                    m.active,
                    m.season,
                  ],
            ),
          );
        offset += 500;
      }
    } else if (kind === "meetings") {
      const p = range(
        filters.from,
        filters.to,
        (await settings()).value.timezone,
      );
      res.write(
        csvRow([
          "title",
          "start_utc",
          "end_utc",
          "cancelled",
          "going",
          "actual",
        ]),
      );
      const rows = (
        await pool.query(
          `SELECT m.*,(SELECT count(*) FROM rsvps WHERE meeting_id=m.id AND response='going') AS going,(SELECT count(DISTINCT member_id) FROM attendance WHERE meeting_id=m.id AND state='active') AS actual FROM meetings m WHERE start_at>=$1 AND start_at<$2 ORDER BY start_at`,
          [p.start, p.end],
        )
      ).rows;
      for (const m of rows)
        res.write(
          csvRow([
            m.title,
            m.start_at.toISOString(),
            m.end_at.toISOString(),
            m.cancelled,
            m.going,
            m.actual,
          ]),
        );
    } else {
      const r = await report(filters);
      if (kind === "attendance") {
        res.write(
          csvRow([
            "member_code",
            ...(anonymous ? [] : ["name"]),
            "start_utc",
            "end_utc",
            "recorded_seconds",
            "credited_seconds",
            "category",
            "source",
            "state",
            "season",
          ]),
        );
        for (const s of r.sessions)
          res.write(
            csvRow([
              s.member_code,
              ...(anonymous ? [] : [`${s.first_name} ${s.last_name}`]),
              s.start_at.toISOString(),
              s.end_at.toISOString(),
              (+s.end_at - +s.start_at) / 1000,
              s.credited_seconds ?? (+s.end_at - +s.start_at) / 1000,
              s.category,
              s.source,
              s.state,
              s.season,
            ]),
          );
      }
      if (kind === "totals") {
        res.write(
          csvRow([
            "member_code",
            ...(anonymous ? [] : ["name"]),
            "recorded_seconds",
            "credited_seconds",
            "visits",
            "active_days",
          ]),
        );
        for (const m of r.leaderboard)
          res.write(
            csvRow([
              m.code,
              ...(anonymous ? [] : [m.name]),
              m.recordedSeconds,
              m.seconds,
              m.visits,
              m.activeDays,
            ]),
          );
      }
      if (kind === "adjustments") {
        res.write(
          csvRow([
            "member_code",
            "effective_utc",
            "seconds",
            "season",
            "category",
            ...(anonymous ? [] : ["reason"]),
          ]),
        );
        for (const a of r.adjustments) {
          const m = (
            await pool.query("SELECT member_code FROM members WHERE id=$1", [
              a.member_id,
            ])
          ).rows[0];
          res.write(
            csvRow([
              m.member_code,
              a.effective_at.toISOString(),
              a.seconds,
              a.season,
              a.category,
              ...(anonymous ? [] : [a.reason]),
            ]),
          );
        }
      }
    }
    res.end();
  });
  app.use("/api", (_req, _res, next) =>
    next(new AppError("NOT_FOUND", "Endpoint not found.", 404)),
  );
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    if (!config.production && err.constraint)
      console.error({ databaseCode: err.code, constraint: err.constraint });
    let status = err.status || 500,
      code = err.code || "SERVICE_UNAVAILABLE",
      message = err.message;
    if (err instanceof z.ZodError) {
      status = 400;
      code = "VALIDATION";
      message = err.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
    } else if (err.code === "23P01") {
      status = 409;
      code = "OVERLAP";
      message =
        "This interval overlaps another non-voided session. Review both records.";
    } else if (err.code === "23505") {
      status = 409;
      code = "DUPLICATE";
      message =
        "This account, member, or open session already exists. Reload before retrying.";
    } else if (
      ["23514", "23503", "22P02", "22007", "22008"].includes(err.code)
    ) {
      status = 400;
      code = "VALIDATION";
      message = "A value is invalid or refers to an unavailable record.";
    }
    if (status >= 500) {
      console.error(
        JSON.stringify({
          code: "SERVICE_UNAVAILABLE",
          path: req.path,
          requestId: req.get("idempotency-key"),
        }),
      );
      code = "SERVICE_UNAVAILABLE";
      message =
        "Not recorded — the service is unavailable. Retry with the same request ID.";
    }
    const fields =
      err instanceof z.ZodError
        ? Object.fromEntries(
            err.issues.map((i) => [String(i.path.at(-1) || ""), i.message]),
          )
        : code === "REASON_REQUIRED"
          ? { reason: message }
          : {};
    res.status(status).json({ error: { code, message, fields } });
  });
  return app;
}
async function mutation(
  req: Request,
  op: string,
  fn: Parameters<typeof mutate>[4],
) {
  // Admission runs before opening the domain transaction so rejected attempts
  // consume the limit too. A known committed key may still retrieve its receipt.
  try {
    await rateLimit(`mutation:${req.identity!.id}`, 180, 60);
  } catch (error) {
    const known = (
      await pool.query(
        "SELECT 1 FROM idempotency WHERE actor_id=$1 AND key=$2",
        [req.identity!.id, req.get("idempotency-key") || ""],
      )
    ).rowCount;
    if (!known) throw error;
  }
  return mutate(
    req.identity!.id,
    req.get("idempotency-key"),
    op,
    { path: req.path, body: req.body },
    async (db) => {
      const result = await fn(db);
      return result;
    },
  );
}
async function protectLastAdmin(db: any, memberId: string) {
  const u = (
    await db.query("SELECT 1 FROM users WHERE member_id=$1 AND role='admin'", [
      memberId,
    ])
  ).rowCount;
  if (
    u &&
    Number(
      (
        await db.query(
          "SELECT count(*) FROM users u JOIN members m ON m.id=u.member_id WHERE u.role='admin' AND m.active AND m.id<>$1",
          [memberId],
        )
      ).rows[0].count,
    ) === 0
  )
    throw new AppError(
      "LAST_ADMIN",
      "The last active administrator cannot be archived or demoted.",
    );
}
export function safeReturn(value: unknown) {
  return typeof value === "string" &&
    /^\/(tap\/room|me(?:\/history|\/profile)?|calendar|admin(?:\/[a-z-]+)?)$/.test(
      value,
    )
    ? value
    : "/tap/room";
}
export function validPublicUrl() {
  try {
    const u = new URL(config.publicUrl);
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (
      isIP(host) ||
      !host.includes(".") ||
      [
        "localhost",
        "example.com",
        "example.org",
        "example.net",
        "example",
        "local",
        "test",
        "invalid",
      ].some((s) => host === s || host.endsWith("." + s))
    )
      return "";
    return u.protocol === "https:" &&
      !["localhost", "127.0.0.1"].includes(u.hostname) &&
      !u.hostname.endsWith(".example") &&
      !u.hostname.endsWith(".example.org") &&
      !u.hostname.endsWith(".local") &&
      !u.username &&
      !u.password
      ? u.origin
      : "";
  } catch {
    return "";
  }
}
async function getGoals(memberId?: string, subteams: string[] = []) {
  const rows = (
    await pool.query(
      `SELECT * FROM goals ${memberId ? "WHERE member_id=$1 OR (member_id IS NULL AND (subteam IS NULL OR subteam=ANY($2::text[])))" : ""} ORDER BY end_at`,
      memberId ? [memberId, subteams] : [],
    )
  ).rows;
  const out = [];
  for (const g of rows) {
    const r = await report({
      from: DateTime.fromJSDate(g.start_at)
        .setZone((await settings()).value.timezone)
        .toISODate()!,
      to: DateTime.fromJSDate(g.end_at)
        .minus({ milliseconds: 1 })
        .setZone((await settings()).value.timezone)
        .toISODate()!,
      season: g.season,
      ...(g.member_id
        ? { memberId: g.member_id }
        : g.subteam
          ? { subteam: g.subteam }
          : memberId
            ? { memberId }
            : {}),
    });
    out.push({ ...g, creditedHours: r.creditedSeconds / 3600 });
  }
  return out;
}

import {
  scrypt as _scrypt,
  randomBytes,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import type { Request, Response, NextFunction } from "express";
import { AppError, pool, transaction, settings } from "./db.js";
const scrypt = promisify(_scrypt);
export const hashToken = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export const token = () => randomBytes(32).toString("base64url");
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${((await scrypt(password, salt, 64)) as Buffer).toString("hex")}`;
}
export async function verifyPassword(password: string, hash: string) {
  const [salt, h] = hash.split(":");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return (
    !!h &&
    derived.length === Buffer.from(h, "hex").length &&
    timingSafeEqual(derived, Buffer.from(h, "hex"))
  );
}
export type Identity = {
  id: string;
  member_id: string;
  role: "member" | "staff" | "admin";
  auth_version: number;
  active: boolean;
  approval: string;
  first_name: string;
  last_name: string;
  preferred_name: string;
  email: string;
  username: string;
  subteams: string[];
  member_code: string;
  season: string;
  preferences: any;
};
declare module "express-session" {
  interface SessionData {
    userId?: string;
    authVersion?: number;
    csrf?: string;
    issuedAt?: number;
  }
}
declare module "express-serve-static-core" {
  interface Request {
    identity?: Identity;
  }
}
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  try {
    if (req.session.userId) {
      const { rows } = await pool.query(
        "SELECT u.id,u.member_id,u.role,u.auth_version,u.email,u.username,m.active,m.approval,m.first_name,m.last_name,m.preferred_name,m.subteams,m.member_code,m.season,m.preferences FROM users u JOIN members m ON m.id=u.member_id WHERE u.id=$1",
        [req.session.userId],
      );
      const u = rows[0];
      if (u && u.auth_version === req.session.authVersion && u.active) {
        req.identity = u;
        req.session.cookie.maxAge =
          Math.min(
            400,
            Math.max(1, Number((await settings()).value.sessionDays) || 365),
          ) * 86400000;
      } else req.session.destroy(() => {});
    }
    next();
  } catch (e) {
    next(e);
  }
}
export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.identity)
      return next(new AppError("UNAUTHENTICATED", "Sign in to continue.", 401));
    if (roles.length && !roles.includes(req.identity.role))
      return next(
        new AppError("FORBIDDEN", "This action requires staff access.", 403),
      );
    next();
  };
}
export function ownOrStaff(req: Request, id: string) {
  if (req.identity!.role === "member" && id !== req.identity!.member_id)
    throw new AppError(
      "FORBIDDEN",
      "You may only access your own records.",
      403,
    );
}
export function reason(value: unknown) {
  if (
    typeof value !== "string" ||
    value.trim().length < 5 ||
    value.length > 2000
  )
    throw new AppError(
      "REASON_REQUIRED",
      "Provide a reason of 5–2,000 characters.",
    );
  return value.trim();
}
export async function rateLimit(
  key: string,
  limit: number,
  seconds: number,
  connection: Pick<typeof pool, "query"> = pool,
) {
  const { rows } = await connection.query(
    `INSERT INTO rate_limits(key,count,expires_at) VALUES($1,1,now()+$2*interval '1 second') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN rate_limits.expires_at<now() THEN 1 ELSE rate_limits.count+1 END,expires_at=CASE WHEN rate_limits.expires_at<now() THEN now()+$2*interval '1 second' ELSE rate_limits.expires_at END RETURNING count`,
    [key, seconds],
  );
  if (rows[0].count > limit)
    throw new AppError(
      "RATE_LIMITED",
      "Too many attempts. Wait a moment and retry.",
      429,
    );
}
export async function revokeUser(
  db: Parameters<Parameters<typeof transaction>[0]>[0],
  userId: string,
) {
  await db.query("UPDATE users SET auth_version=auth_version+1 WHERE id=$1", [
    userId,
  ]);
  await db.query(`DELETE FROM auth_sessions WHERE sess->>'userId'=$1`, [
    userId,
  ]);
}

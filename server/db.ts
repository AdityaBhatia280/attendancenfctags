import pg from "pg";
import { config } from "./config.js";
export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: Number(process.env.DB_POOL_MAX || (process.env.VERCEL ? 3 : 12)),
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 10000,
  allowExitOnIdle: true,
});
export type DB = pg.PoolClient;
export async function transaction<T>(fn: (db: DB) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const value = await fn(db);
    await db.query("COMMIT");
    return value;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
export async function settings(db: Pick<DB, "query"> = pool) {
  return (await db.query("SELECT value,version FROM settings WHERE id=1"))
    .rows[0];
}
export async function lockMember(db: DB, id: string) {
  const r = await db.query("SELECT * FROM members WHERE id=$1 FOR UPDATE", [
    id,
  ]);
  if (!r.rows[0]) throw new AppError("NOT_FOUND", "Member not found.", 404);
  return r.rows[0];
}
export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export async function audit(
  db: DB,
  actor: string,
  operation: string,
  target: string,
  before: unknown,
  after: unknown,
  reason: string,
  key: string,
  source = "staff",
) {
  await db.query(
    "INSERT INTO audit(actor_id,operation,target,before_value,after_value,reason,request_id,source) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [
      actor,
      operation,
      target,
      before == null ? null : JSON.stringify(before),
      after == null ? null : JSON.stringify(after),
      reason,
      key,
      source,
    ],
  );
}

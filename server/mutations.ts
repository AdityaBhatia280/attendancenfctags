import {
  createHash,
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";
import { config } from "./config.js";
import { AppError, transaction, audit, pool, type DB } from "./db.js";
export async function mutate<T>(
  actor: string,
  key: unknown,
  operation: string,
  input: unknown,
  fn: (db: DB) => Promise<T>,
): Promise<T> {
  if (typeof key !== "string" || key.length < 16 || key.length > 120)
    throw new AppError(
      "IDEMPOTENCY_REQUIRED",
      "A valid request ID is required.",
    );
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ operation, input }))
    .digest("hex");
  try {
    return await transaction(async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
        `${actor}:${key}`,
      ]);
      const previous = (
        await db.query(
          "SELECT * FROM idempotency WHERE actor_id=$1 AND key=$2",
          [actor, key],
        )
      ).rows[0];
      if (previous) {
        if (previous.fingerprint !== fingerprint)
          throw new AppError(
            "IDEMPOTENCY_CONFLICT",
            "That request ID was used for different data.",
            409,
          );
        return decodeResult(previous.result);
      }
      const result = await fn(db);
      const negative = (
        await db.query(
          `WITH totals AS(SELECT member_id,season,sum(n) AS total FROM(SELECT member_id,season,COALESCE(credited_seconds,extract(epoch FROM(end_at-start_at))) AS n FROM attendance WHERE state='active' AND end_at IS NOT NULL UNION ALL SELECT member_id,season,seconds FROM adjustments WHERE NOT voided) t GROUP BY member_id,season) SELECT 1 FROM totals WHERE total<0 LIMIT 1`,
        )
      ).rowCount;
      if (negative)
        throw new AppError(
          "NEGATIVE_TOTAL",
          "This change would produce negative season credit. Resolve the adjustment ledger first.",
        );
      await db.query(
        "INSERT INTO idempotency(actor_id,key,fingerprint,result) VALUES($1,$2,$3,$4)",
        [actor, key, fingerprint, JSON.stringify(encodeResult(result))],
      );
      await audit(
        db,
        actor,
        operation,
        "request",
        null,
        { committed: true },
        "Request committed",
        key,
        "api",
      );
      return result;
    });
  } catch (error) {
    // Record rejected attempts separately from the rolled-back domain transaction.
    // Only stable error codes enter the event; never persist submitted secrets.
    if (error instanceof AppError) {
      await pool
        .query(
          "INSERT INTO attendance_events(actor_id,member_id,action,request_id,outcome) SELECT id,member_id,$2,$3,$4 FROM users WHERE id=$1",
          [
            actor,
            `rejected:${operation}`,
            key,
            { code: error.code, committed: false },
          ],
        )
        .catch(() => {});
    }
    throw error;
  }
}
// Invitations/display credentials are returned once to the administrator. Encrypt
// replay receipts at rest so hashing tokens elsewhere is not undermined by this table.
function encodeResult(value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    createHash("sha256").update(config.secret).digest(),
    iv,
  );
  const payload = Buffer.concat([
    cipher.update(JSON.stringify(value)),
    cipher.final(),
  ]);
  return {
    encrypted: payload.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}
function decodeResult(value: any) {
  if (!value?.encrypted) return value;
  const cipher = createDecipheriv(
    "aes-256-gcm",
    createHash("sha256").update(config.secret).digest(),
    Buffer.from(value.iv, "base64"),
  );
  cipher.setAuthTag(Buffer.from(value.tag, "base64"));
  return JSON.parse(
    Buffer.concat([
      cipher.update(Buffer.from(value.encrypted, "base64")),
      cipher.final(),
    ]).toString(),
  );
}

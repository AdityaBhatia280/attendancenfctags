import { pool, transaction } from "../server/db.js";
import { hashPassword } from "../server/security.js";
const [email, first, last] = process.argv.slice(2);
const password = process.env.BOOTSTRAP_PASSWORD;
if (!email || !first || !last || !password || password.length < 12)
  throw new Error(
    "Set BOOTSTRAP_PASSWORD (12+ characters), then npm run admin:create -- email first last. No default password is provided.",
  );
await transaction(async (db) => {
  await db.query("SELECT pg_advisory_xact_lock(7503002)");
  if ((await db.query("SELECT 1 FROM users WHERE role='admin'")).rowCount)
    throw new Error("An administrator exists. Use staff management instead.");
  const m = (
    await db.query(
      "INSERT INTO members(member_code,first_name,last_name,email,kind) VALUES('ADMIN-001',$1,$2,$3,'mentor') RETURNING id",
      [first, last, email.toLowerCase()],
    )
  ).rows[0];
  await db.query(
    "INSERT INTO users(member_id,email,password_hash,role) VALUES($1,$2,$3,'admin')",
    [m.id, email.toLowerCase(), await hashPassword(password)],
  );
});
console.log("Administrator created.");
await pool.end();

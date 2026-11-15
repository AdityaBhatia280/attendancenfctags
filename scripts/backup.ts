import { readFile, writeFile, mkdir } from "node:fs/promises";
import { pool, transaction } from "../server/db.js";
import { migrate } from "./migrate.js";
const tables = [
  "members",
  "users",
  "settings",
  "meeting_series",
  "meetings",
  "rsvps",
  "attendance",
  "adjustments",
  "corrections",
  "goals",
  "audit",
  "attendance_events",
  "invitations",
  "notifications",
  "display_credentials",
  "room_codes",
  "idempotency",
  "import_rows",
  "rate_limits",
  "auth_sessions",
];
export async function backup(path: string) {
  const payload = await transaction(async (db) => {
    await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const data: Record<string, any[]> = {};
    for (const table of tables)
      data[table] = (await db.query(`SELECT * FROM ${table}`)).rows;
    return {
      format: "radicubs-logical-v1",
      createdAt: new Date().toISOString(),
      migrations: (
        await db.query("SELECT name FROM schema_migrations ORDER BY name")
      ).rows.map((r) => r.name),
      tables: data,
    };
  });
  await writeFile(path, JSON.stringify(payload), { mode: 0o600 });
  return payload;
}
export async function restore(path: string) {
  const payload = JSON.parse(await readFile(path, "utf8"));
  if (payload.format !== "radicubs-logical-v1")
    throw new Error("Unsupported backup format.");
  await migrate();
  await transaction(async (db) => {
    const applied = (
      await db.query("SELECT name FROM schema_migrations ORDER BY name")
    ).rows.map((r) => r.name);
    if (JSON.stringify(applied) !== JSON.stringify(payload.migrations))
      throw new Error(
        "Backup schema differs. Restore with the source version that created it.",
      );
    for (const table of tables.filter((t) => t !== "settings"))
      if ((await db.query(`SELECT 1 FROM ${table} LIMIT 1`)).rowCount)
        throw new Error(
          "Restore target must be an empty disposable/new database. No existing records will be overwritten.",
        );
    await db.query("DELETE FROM settings");
    for (const table of tables) {
      if (!Array.isArray(payload.tables[table]))
        throw new Error(`Missing ${table}`);
      if (payload.tables[table].length)
        await db.query(
          `INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table},$1::jsonb)`,
          [JSON.stringify(payload.tables[table])],
        );
    }
    for (const table of ["audit", "attendance_events"])
      await db.query(
        `SELECT setval(pg_get_serial_sequence('${table}','id'),GREATEST(COALESCE((SELECT max(id) FROM ${table}),0),1),EXISTS(SELECT 1 FROM ${table}))`,
      );
  });
}
if (process.argv[1]?.endsWith("backup.ts")) {
  const [mode, path] = process.argv.slice(2);
  if (!path || !["backup", "restore"].includes(mode))
    throw new Error(
      "Use npm run db:backup -- backup PATH or npm run db:backup -- restore PATH. Use a private, encrypted volume.",
    );
  await mkdir(".local", { recursive: true });
  if (mode === "backup") await backup(path);
  else await restore(path);
  console.log(
    `${mode} completed. Protect this full database archive; it includes account hashes and private records.`,
  );
  await pool.end();
}

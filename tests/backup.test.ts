import { it, expect } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import "dotenv/config";
it("backs up and restores the actual development database into an empty disposable PostgreSQL database", async () => {
  const url =
    process.env.DATABASE_URL ||
    "postgresql://radicubs:local-development-only@127.0.0.1:54329/radicubs";
  const owner = new pg.Pool({ connectionString: url }),
    targetName = `radicubs_restore_test_${Date.now()}`;
  if (!/^radicubs_restore_test_\d+$/.test(targetName))
    throw new Error("Unsafe restore target.");
  const path = resolve(".local", `${targetName}.json`),
    run = promisify(execFile);
  await mkdir(".local", { recursive: true });
  let target: pg.Pool | undefined;
  try {
    await owner.query(`CREATE DATABASE "${targetName}"`);
    const targetUrl = new URL(url);
    targetUrl.pathname = "/" + targetName;
    await run(
      process.execPath,
      ["node_modules/tsx/dist/cli.mjs", "scripts/backup.ts", "backup", path],
      { env: { ...process.env, DATABASE_URL: url } },
    );
    await run(
      process.execPath,
      ["node_modules/tsx/dist/cli.mjs", "scripts/backup.ts", "restore", path],
      { env: { ...process.env, DATABASE_URL: targetUrl.toString() } },
    );
    target = new pg.Pool({ connectionString: targetUrl.toString() });
    for (const table of [
      "members",
      "users",
      "attendance",
      "audit",
      "attendance_events",
      "corrections",
      "meetings",
      "adjustments",
      "settings",
    ]) {
      const before = (await owner.query(`SELECT count(*) FROM ${table}`))
        .rows[0].count;
      const after = (await target.query(`SELECT count(*) FROM ${table}`))
        .rows[0].count;
      expect(after, `${table} restored row count`).toBe(before);
    }
    const original = (
      await owner.query(
        "SELECT id,operation,reason FROM audit ORDER BY id LIMIT 1",
      )
    ).rows;
    expect(
      (
        await target.query(
          "SELECT id,operation,reason FROM audit ORDER BY id LIMIT 1",
        )
      ).rows,
    ).toEqual(original);
    // The restore tool must refuse a populated target rather than overwriting it.
    await expect(
      run(
        process.execPath,
        ["node_modules/tsx/dist/cli.mjs", "scripts/backup.ts", "restore", path],
        { env: { ...process.env, DATABASE_URL: targetUrl.toString() } },
      ),
    ).rejects.toThrow();
  } finally {
    await target?.end();
    await owner.query(`DROP DATABASE IF EXISTS "${targetName}" WITH(FORCE)`);
    await owner.end();
    await unlink(path).catch(() => {});
  }
}, 60000);

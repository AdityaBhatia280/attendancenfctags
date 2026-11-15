import "dotenv/config";
import EmbeddedPostgres from "embedded-postgres";
import { existsSync, mkdirSync } from "node:fs";
if (process.env.NODE_ENV === "production")
  throw new Error(
    "Embedded database is development-only. Use managed PostgreSQL in production.",
  );
mkdirSync(".data", { recursive: true });
const db = new EmbeddedPostgres({
  databaseDir: ".data/postgres",
  user: "radicubs",
  password: process.env.LOCAL_DB_PASSWORD || "local-development-only",
  port: 54329,
  persistent: true,
  authMethod: "scram-sha-256",
  postgresFlags: ["-h", "127.0.0.1"],
  onLog: () => {},
  onError: (m) => console.error(String(m)),
});
if (!existsSync(".data/postgres/PG_VERSION")) await db.initialise();
await db.start();
try {
  await db.createDatabase("radicubs");
} catch (e) {
  if (!String(e).includes("already exists")) throw e;
}
console.log(
  "Development PostgreSQL ready at 127.0.0.1:54329. Keep this terminal running.",
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, async () => {
    await db.stop();
    process.exit(0);
  });
setInterval(() => {}, 60000);

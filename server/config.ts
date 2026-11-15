import "dotenv/config";
import { randomBytes } from "node:crypto";
const production = process.env.NODE_ENV === "production";
if (
  production &&
  (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 40)
)
  throw new Error("Production requires SESSION_SECRET (40+ characters).");
export const config = {
  production,
  databaseUrl:
    process.env.DATABASE_URL ||
    "postgresql://radicubs:local-development-only@127.0.0.1:54329/radicubs",
  secret: process.env.SESSION_SECRET || randomBytes(48).toString("hex"),
  appUrl: process.env.APP_URL || "http://localhost:3000",
  publicUrl: process.env.PUBLIC_URL || "",
  port: Number(process.env.PORT || 3000),
  recoveryContact: process.env.RECOVERY_CONTACT || "",
};
if (
  production &&
  (!config.appUrl.startsWith("https://") || !config.recoveryContact)
)
  throw new Error(
    "Production requires HTTPS APP_URL and a real RECOVERY_CONTACT for administrator-assisted recovery.",
  );

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
if (existsSync(".env")) {
  console.log(".env already exists; left unchanged.");
} else {
  const source = readFileSync(".env.example", "utf8").replace(
    "SESSION_SECRET=",
    "SESSION_SECRET=" + randomBytes(48).toString("hex"),
  );
  writeFileSync(".env", source, { mode: 0o600 });
  console.log("Created ignored .env with a random session secret.");
}

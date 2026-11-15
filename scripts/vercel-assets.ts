import { cp, mkdir } from "node:fs/promises";
// public/ is generated, reserved for Vercel's static CDN output and gitignored.
// No database, local credentials, or runtime files are copied.
await mkdir("public", { recursive: true });
await cp("dist/client", "public", { recursive: true });
console.log("Prepared Vercel static assets from dist/client.");

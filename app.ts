import express from "express";
import { resolve } from "node:path";
import { createApp } from "./server/app.js";
import { config } from "./server/config.js";

// Vercel's Express entry point. The normal npm start server remains unchanged.
// Vercel serves public/assets through its CDN; application routes return the SPA.
const app = express();
if (config.production) app.set("trust proxy", 1);
// Generated public assets are not always collected by Vercel's CDN when the
// Express builder runs a custom build. Keep an explicit, narrowly scoped fallback.
app.get("/assets/:filename", (req, res) => {
  const filename = String(req.params.filename);
  if (!/^[A-Za-z0-9_.-]+\.(js|css|woff2?|svg|png|jpe?g|webp)$/.test(filename))
    return res.sendStatus(404);
  res.set("X-Content-Type-Options", "nosniff");
  res.sendFile(
    resolve("public/assets", filename),
    { immutable: true, maxAge: "1y" },
    (error) => {
      if (error && !res.headersSent) res.sendStatus(404);
    },
  );
});
app.use(createApp());
app.get("/{*path}", (_req, res) => res.sendFile(resolve("public/index.html")));
export default app;

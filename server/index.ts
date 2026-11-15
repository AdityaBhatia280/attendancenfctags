import express from "express";
import { resolve } from "node:path";
import { createApp } from "./app.js";
import { config } from "./config.js";
const app = createApp();
if (config.production) {
  app.use(express.static(resolve("dist/client"), { index: false }));
  app.get("/{*path}", (_req, res) =>
    res.sendFile(resolve("dist/client/index.html")),
  );
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
}
app.listen(config.port, "0.0.0.0", () =>
  console.log(`Radicubs Attendance is running at ${config.appUrl}`),
);

import express from "express";
import { resolve } from "node:path";
import { createApp } from "./server/app.js";

// Vercel's Express entry point. The normal npm start server remains unchanged.
// Vercel serves public/assets through its CDN; application routes return the SPA.
const app = express();
app.use(createApp());
app.get("/{*path}", (_req, res) => res.sendFile(resolve("public/index.html")));
export default app;

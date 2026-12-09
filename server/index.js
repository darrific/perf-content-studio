import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createAuth } from "./auth.js";
import { createStats } from "./stats.js";
import { fragranticaPhoto, photo } from "./photos.js";
import { caption } from "./caption.js";
import { createNotes } from "./notes.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// minimal .env loader (no dependency)
const envFile = path.join(root, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const dev = process.argv.includes("--dev");
const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "DENY");
  next();
});

const auth = createAuth(root);
const api = express.Router();
api.post("/auth/login", express.json({ limit: "4kb" }), auth.login);
api.post("/auth/logout", auth.logout);
api.get("/auth/me", auth.me);
api.use(auth.require);
api.get("/stats", createStats(root));
api.post("/photo", express.raw({ type: () => true, limit: "25mb" }), photo);
api.get("/fragrantica-photo/:id", fragranticaPhoto);
api.post("/caption", express.json({ limit: "64kb" }), caption);
const notes = createNotes(root);
api.get("/notes", notes.list);
api.get("/notes/:slug", notes.get);
api.post("/notes/:slug", express.raw({ type: () => true, limit: "25mb" }), notes.put);
api.delete("/notes/:slug", notes.remove);
api.use((req, res) => res.status(404).json({ error: "Not found." }));
app.use("/api", (req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); }, api);

if (dev) {
  const { createServer } = await import("vite");
  const vite = await createServer({ root, server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
} else {
  const dist = path.join(root, "dist");
  app.use(express.static(dist, { index: false, maxAge: "1y", immutable: true,
    setHeaders: (res, p) => { if (!p.includes(`${path.sep}assets${path.sep}`)) res.setHeader("Cache-Control", "no-cache"); } }));
  app.get(/.*/, (req, res) => res.sendFile(path.join(dist, "index.html"), { headers: { "Cache-Control": "no-cache" } }));
}

const port = Number(process.env.PORT) || (dev ? 5180 : 8080);
app.listen(port, () => console.log(`perf. studio → http://localhost:${port}`));

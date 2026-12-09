// Note photos uploaded by the team (e.g. a photo of bergamot). They replace perf.'s built-in note icon
// on every stats slide that lists that note.
//
//   GET    /api/notes          → { notes: ["bergamot", …] }
//   GET    /api/notes/:slug    → the PNG
//   POST   /api/notes/:slug    body: image bytes
//   DELETE /api/notes/:slug
//
// NOTES_DIR: where they're kept (default data/notes; in Docker, inside the state volume)
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { preparePhoto } from "./photos.js";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function createNotes(root, env = process.env) {
  const dir = path.resolve(env.NOTES_DIR || path.join(root, "data", "notes"));
  fs.mkdirSync(dir, { recursive: true });
  const file = (slug) => path.join(dir, `${slug}.png`);
  const valid = (req, res) => {
    const s = String(req.params.slug || "");
    if (s.length > 60 || !SLUG.test(s)) { res.status(400).json({ error: "Bad note name." }); return null; }
    return s;
  };

  return {
    list(req, res) {
      const notes = fs.readdirSync(dir).filter((f) => f.endsWith(".png")).map((f) => f.slice(0, -4)).sort();
      res.json({ notes });
    },
    get(req, res) {
      const s = valid(req, res); if (!s) return;
      if (!fs.existsSync(file(s))) return res.status(404).json({ error: "No photo for that note." });
      res.setHeader("Cache-Control", "private, no-cache");
      res.sendFile(file(s));
    },
    async put(req, res) {
      const s = valid(req, res); if (!s) return;
      if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "No image received." });
      try {
        const { data, kind } = await preparePhoto(req.body, 800);
        const transparent = kind === "cutout";
        // 256² square, shown filling a circle: a cut-out sits inside with a margin, any other photo is cropped to fill
        const T = { r: 0, g: 0, b: 0, alpha: 0 };
        const out = transparent
          ? await sharp(data).resize(200, 200, { fit: "contain", background: T }).extend({ top: 28, bottom: 28, left: 28, right: 28, background: T }).png().toBuffer()
          : await sharp(data).resize(256, 256, { fit: "cover" }).png().toBuffer();
        fs.writeFileSync(file(s) + ".tmp", out);
        fs.renameSync(file(s) + ".tmp", file(s));
        res.json({ ok: true, transparent });
      } catch (e) {
        console.error("[notes]", e);
        res.status(422).json({ error: "Couldn't read that image. Try a JPG or PNG." });
      }
    },
    remove(req, res) {
      const s = valid(req, res); if (!s) return;
      fs.rmSync(file(s), { force: true });
      res.json({ ok: true });
    },
  };
}

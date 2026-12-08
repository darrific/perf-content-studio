// Product photo cut-outs. Runs on this server (no third-party upload).
//
// POST /api/cutout   body: the image bytes   ?mode=auto|remove|keep
//   auto   — keep the photo's own transparency if it already has a cut-out background, else remove it
//   remove — always remove the background
//   keep   — don't remove anything (just orient, resize and trim)
// Responds with a trimmed PNG and an X-Cutout header: "existing", "removed" or "kept".
import sharp from "sharp";
import { removeBackground } from "@imgly/background-removal-node";

const MAX_SIDE = 1600;
// "small" (quantized, ~4 s a photo, ~1 GB RAM) suits a Droplet; "medium" is a little cleaner but needs far more.
const MODEL = process.env.CUTOUT_MODEL === "medium" ? "medium" : "small";
let queue = Promise.resolve(); // one removal at a time keeps memory use predictable

const run = (png) => {
  const job = queue.then(() => removeBackground(new Blob([png], { type: "image/png" }), {
    model: MODEL,
    output: { format: "image/png", quality: 1 },
  }));
  queue = job.catch(() => {});
  return job;
};

/** Loads the model at startup so the first photo isn't slow. */
export async function warmUp() {
  const t = Date.now();
  try {
    await run(await sharp({ create: { width: 64, height: 64, channels: 3, background: "#ffffff" } }).png().toBuffer());
    console.log(`[cutout] ${MODEL} model ready in ${Date.now() - t} ms`);
  } catch (e) { console.warn("[cutout] warm-up failed:", e?.message ?? e); }
}

async function hasCutout(img) {
  const { data, info } = await img.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 4) return false;
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 16) clear++;
  return clear / (data.length / 4) > 0.03;
}

async function trim(png) {
  try {
    const out = await sharp(png).trim({ threshold: 8 }).png().toBuffer();
    return out;
  } catch { return png; } // a fully opaque image has nothing to trim
}

/** Orients, resizes and (unless mode is "keep") removes the background. Returns a trimmed PNG. */
export async function processImage(buf, mode = "auto", maxSide = MAX_SIDE) {
  const base = sharp(buf, { failOn: "none" }).rotate().resize(maxSide, maxSide, { fit: "inside", withoutEnlargement: true });
  const meta = await base.clone().metadata();
  const already = meta.hasAlpha && (await hasCutout(base));
  if (mode === "keep" || (mode === "auto" && already)) {
    const png = await base.png().toBuffer();
    return already ? { png: await trim(png), how: "existing" } : { png, how: "kept" };
  }
  const input = await base.flatten({ background: "#ffffff" }).png().toBuffer();
  const blob = await run(input);
  return { png: await trim(Buffer.from(await blob.arrayBuffer())), how: "removed" };
}

export const cutMode = (m) => (["auto", "remove", "keep"].includes(m) ? m : "auto");

export async function cutout(req, res) {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "No image received." });
  try {
    const { png, how } = await processImage(req.body, cutMode(req.query.mode));
    res.setHeader("Content-Type", "image/png");
    res.setHeader("X-Cutout", how);
    res.setHeader("Cache-Control", "no-store");
    res.end(png);
  } catch (e) {
    console.error("[cutout]", e);
    res.status(422).json({ error: "Couldn't read that image. Try a JPG or PNG." });
  }
}

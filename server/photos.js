// Product photo preparation: fixes phone rotation, caps the size, and sorts photos into three kinds:
//   cutout — transparent background (a cut-out PNG): trimmed to the product, returned as PNG
//   white  — plain white background (most product shots): trimmed to the product, returned as JPEG;
//            it sits straight on the slide's white arch, like a cut-out
//   photo  — anything else: returned as JPEG; the slides show it on a rounded card
//
// POST /api/photo                   body: the image bytes   → the prepared image, X-Photo: cutout | white | photo
// GET  /api/fragrantica-photo/:id   → Fragrantica's bottle photo for that perfume, prepared the same way
import sharp from "sharp";

const MAX_SIDE = 1600;

async function isCutout(img) {
  const { data, info } = await img.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 4) return false;
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 16) clear++;
  return clear / (data.length / 4) > 0.03;
}

/** True when the background is plain white: nearly all edge pixels are white, or (for products cropped tight
 *  against the frame) all four corners are white and most of the edges are. */
async function hasWhiteBackground(img) {
  const { data, info } = await img.clone().flatten({ background: "#ffffff" }).resize(200, 200, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  const isWhite = (x, y) => { const o = (y * w + x) * c; return Math.min(data[o], data[o + 1], data[o + 2]) >= 240; };
  let white = 0, n = 0;
  const edge = (x, y) => { n++; if (isWhite(x, y)) white++; };
  for (let x = 0; x < w; x++) { edge(x, 0); edge(x, h - 1); }
  for (let y = 1; y < h - 1; y++) { edge(0, y); edge(w - 1, y); }
  const edges = white / n;
  if (edges >= 0.97) return true;
  const k = Math.max(4, Math.round(Math.min(w, h) * 0.06));
  const corner = (x0, y0) => {
    let wc = 0;
    for (let y = y0; y < y0 + k; y++) for (let x = x0; x < x0 + k; x++) if (isWhite(x, y)) wc++;
    return wc / (k * k) >= 0.9;
  };
  return edges >= 0.6 && corner(0, 0) && corner(w - k, 0) && corner(0, h - k) && corner(w - k, h - k);
}

/** Returns { data, type, kind }. */
export async function preparePhoto(buf, maxSide = MAX_SIDE) {
  const base = sharp(buf, { failOn: "none" }).rotate().resize(maxSide, maxSide, { fit: "inside", withoutEnlargement: true });
  const meta = await base.clone().metadata();
  if (meta.hasAlpha && (await isCutout(base))) {
    const png = await base.png().toBuffer();
    let data = png;
    try { data = await sharp(png).trim({ threshold: 8 }).png().toBuffer(); } catch { /* nothing to trim */ }
    return { data, type: "image/png", kind: "cutout" };
  }
  const flat = await base.flatten({ background: "#ffffff" }).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  if (await hasWhiteBackground(sharp(flat))) {
    let data = flat;
    try { data = await sharp(flat).trim({ background: "#ffffff", threshold: 14 }).jpeg({ quality: 92, mozjpeg: true }).toBuffer(); } catch { /* all white */ }
    return { data, type: "image/jpeg", kind: "white" };
  }
  return { data: flat, type: "image/jpeg", kind: "photo" };
}

function send(res, { data, type, kind }, cache = "no-store") {
  res.setHeader("Content-Type", type);
  res.setHeader("X-Photo", kind);
  res.setHeader("Cache-Control", cache);
  res.end(data);
}

export async function photo(req, res) {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "No image received." });
  try {
    send(res, await preparePhoto(req.body));
  } catch (e) {
    console.error("[photo]", e?.message ?? e);
    res.status(422).json({ error: "Couldn't read that image. Try a JPG or PNG." });
  }
}

// ------------------------------------------------------------------ Fragrantica fallback photo
const cache = new Map(); // id → prepared photo (small LRU)
const SOURCES = (id) => [`https://fimgs.net/mdimg/perfume/o.${id}.jpg`, `https://fimgs.net/mdimg/perfume/375x500.${id}.jpg`];

export async function fragranticaPhoto(req, res) {
  const id = String(req.params.id || "");
  if (!/^\d{1,7}$/.test(id)) return res.status(400).json({ error: "Bad perfume id." });
  let hit = cache.get(id);
  if (!hit) {
    for (const url of SOURCES(id)) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { Accept: "image/*" } });
        const ct = r.headers.get("content-type") || "";
        if (!r.ok || !ct.startsWith("image/")) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 500) continue; // placeholder
        hit = await preparePhoto(buf);
        break;
      } catch { /* try the next size */ }
    }
    if (!hit) return res.status(404).json({ error: "No Fragrantica photo for this perfume." });
    cache.set(id, hit);
    if (cache.size > 100) cache.delete(cache.keys().next().value);
  }
  send(res, hit, "private, max-age=86400");
}

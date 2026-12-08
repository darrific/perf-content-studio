// Product photo preparation: fixes phone rotation, caps the size, and keeps transparency.
//
// POST /api/photo   body: the image bytes
// Photos that already have a transparent background (cut-out PNGs) are trimmed to the product and returned as PNG.
// Others are returned as JPEG; the slides show them on a rounded card.
// X-Photo header: "transparent" or "opaque".
import sharp from "sharp";

const MAX_SIDE = 1600;

async function isCutout(img) {
  const { data, info } = await img.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 4) return false;
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 16) clear++;
  return clear / (data.length / 4) > 0.03;
}

/** Returns { data, type, transparent }. */
export async function preparePhoto(buf, maxSide = MAX_SIDE) {
  const base = sharp(buf, { failOn: "none" }).rotate().resize(maxSide, maxSide, { fit: "inside", withoutEnlargement: true });
  const meta = await base.clone().metadata();
  if (meta.hasAlpha && (await isCutout(base))) {
    const png = await base.png().toBuffer();
    let data = png;
    try { data = await sharp(png).trim({ threshold: 8 }).png().toBuffer(); } catch { /* nothing to trim */ }
    return { data, type: "image/png", transparent: true };
  }
  const data = await base.flatten({ background: "#ffffff" }).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  return { data, type: "image/jpeg", transparent: false };
}

export async function photo(req, res) {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "No image received." });
  try {
    const { data, type, transparent } = await preparePhoto(req.body);
    res.setHeader("Content-Type", type);
    res.setHeader("X-Photo", transparent ? "transparent" : "opaque");
    res.setHeader("Cache-Control", "no-store");
    res.end(data);
  } catch (e) {
    console.error("[photo]", e?.message ?? e);
    res.status(422).json({ error: "Couldn't read that image. Try a JPG or PNG." });
  }
}

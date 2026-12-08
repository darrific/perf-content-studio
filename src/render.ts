// Draws the 1080×1080 carousel slides in perf.'s brand: red / cream, Avigea + Manrope, the arch.
import type { Slide, Stats } from "./types";
import { drawNoteIcon, noteSlug } from "./notes";
import { bestDaypart, longevityLabel, SEASONS, sillageLabel, genderLabel } from "./stats";

export const SIZE = 1080;
const RED = "#b71f2f", RED_DEEP = "#8f1523", CREAM = "#f0e7cc", CREAM_SOFT = "#f8f3e4";
const WHITE = "#ffffff", INK = "#2a1215", INK2 = "#5b4245", MUTED = "#96807f";
const DISPLAY = '"Avigea", Georgia, serif';
const SANS = '"Manrope Variable", "Manrope", system-ui, sans-serif';

type Ctx = CanvasRenderingContext2D;

// ------------------------------------------------------------------ assets
let logo: HTMLImageElement | null = null;
const tinted = new Map<string, HTMLCanvasElement>();

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed to load"));
    img.src = src;
  });
}

export async function prepare() {
  await Promise.all([
    document.fonts.load(`40px ${DISPLAY}`),
    ...[500, 600, 700, 800].map((w) => document.fonts.load(`${w} 20px ${SANS}`)),
  ]);
  if (!logo) logo = await loadImage("/logo.png");
}

function logoIn(color: string) {
  if (!logo) return null;
  let c = tinted.get(color);
  if (!c) {
    c = document.createElement("canvas");
    c.width = logo.naturalWidth; c.height = logo.naturalHeight;
    const x = c.getContext("2d")!;
    x.drawImage(logo, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = color;
    x.fillRect(0, 0, c.width, c.height);
    tinted.set(color, c);
  }
  return c;
}

function drawLogo(ctx: Ctx, color: string, x: number, y: number, h: number, align: "left" | "right" = "left") {
  const l = logoIn(color);
  if (!l) return;
  const w = (l.width / l.height) * h;
  ctx.drawImage(l, align === "left" ? x : x - w, y, w, h);
}

// ------------------------------------------------------------------ helpers
function archPath(ctx: Ctx, x: number, y: number, w: number, h: number) {
  const r = w / 2;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, 0);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2));
}

/** Letter-spaced text (canvas letterSpacing isn't everywhere yet). */
function spaced(ctx: Ctx, text: string, x: number, y: number, spacing: number, align: "left" | "center" | "right" = "left") {
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = align === "left" ? x : align === "center" ? x - total / 2 : x - total;
  const prev = ctx.textAlign;
  ctx.textAlign = "left";
  chars.forEach((c, i) => { ctx.fillText(c, cx, y); cx += widths[i] + spacing; });
  ctx.textAlign = prev;
  return total;
}

/** Largest font size (≤ max) at which text fits maxWidth. */
function fit(ctx: Ctx, text: string, font: (px: number) => string, max: number, maxWidth: number, min = 14) {
  let px = max;
  ctx.font = font(px);
  while (px > min && ctx.measureText(text).width > maxWidth) { px -= 2; ctx.font = font(px); }
  return px;
}

/** Splits a title onto at most two lines, choosing the break that gives the biggest type. */
function titleLines(ctx: Ctx, text: string, font: (px: number) => string, max: number, maxWidth: number) {
  const one = fit(ctx, text, font, max, maxWidth);
  const words = text.split(/\s+/);
  if (one >= max * 0.8 || words.length < 2) return { lines: [text], px: one };
  let best = { lines: [text], px: one };
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
    const px = Math.min(fit(ctx, a, font, max * 0.85, maxWidth), fit(ctx, b, font, max * 0.85, maxWidth));
    if (px > best.px) best = { lines: [a, b], px };
  }
  ctx.font = font(best.px);
  return best;
}

function softShadow(ctx: Ctx, cx: number, cy: number, w: number, h: number, alpha: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, h / w);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
  g.addColorStop(0, `rgba(42,18,21,${alpha})`);
  g.addColorStop(1, "rgba(42,18,21,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function mix(a: string, b: string, t: number) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(",")})`;
}

// ------------------------------------------------------------------ hero / photo slide
function drawHero(ctx: Ctx, s: Extract<Slide, { kind: "hero" }>) {
  // red ground with a soft glow behind the arch
  const g = ctx.createRadialGradient(540, 420, 60, 540, 520, 820);
  g.addColorStop(0, "#c8323f");
  g.addColorStop(1, RED_DEEP);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // echo arches
  ctx.strokeStyle = "rgba(240,231,204,0.10)";
  ctx.lineWidth = 2;
  for (const d of [70, 140]) { archPath(ctx, 170 - d, 210 - d, 740 + d * 2, 870 + d * 2); ctx.stroke(); }

  // the arch: cream ring, white inside
  const ax = 170, ay = 210, aw = 740, ah = 870;
  ctx.fillStyle = CREAM;
  archPath(ctx, ax - 18, ay - 18, aw + 36, ah + 36); ctx.fill();
  ctx.fillStyle = WHITE;
  archPath(ctx, ax, ay, aw, ah); ctx.fill();

  drawLogo(ctx, CREAM, 72, 62, 66);
  if (s.tag) {
    ctx.font = `800 20px ${SANS}`;
    ctx.fillStyle = CREAM;
    ctx.textBaseline = "middle";
    spaced(ctx, s.tag.toUpperCase(), 1008, 96, 3.5, "right");
    ctx.textBaseline = "alphabetic";
  }

  // product
  const lines = s.lines?.filter(Boolean) ?? [];
  const boxX = 250, boxW = 580, boxTop = 300, boxBottom = lines.length ? 812 : 842;
  if (s.image) {
    const img = s.image;
    const k = Math.min(boxW / img.naturalWidth, (boxBottom - boxTop) / img.naturalHeight);
    const w = img.naturalWidth * k, h = img.naturalHeight * k;
    const x = boxX + (boxW - w) / 2, y = boxBottom - h;
    softShadow(ctx, 540, boxBottom + 4, Math.max(220, w * 0.95), 46, 0.22);
    if (s.opaque) {
      // a photo with its own background sits on a rounded card
      ctx.save();
      roundRect(ctx, x, y, w, h, 28); ctx.clip();
      ctx.drawImage(img, x, y, w, h);
      ctx.restore();
      ctx.strokeStyle = CREAM; ctx.lineWidth = 4;
      roundRect(ctx, x, y, w, h, 28); ctx.stroke();
    } else {
      ctx.drawImage(img, x, y, w, h);
    }
  }

  // names, inside the bottom of the arch
  ctx.textAlign = "center";
  let y = boxBottom + 58;
  if (s.brand) {
    ctx.font = `700 21px ${SANS}`;
    ctx.fillStyle = MUTED;
    spaced(ctx, s.brand.toUpperCase(), 540, y, 4.5, "center");
    y += 18;
  }
  const t = titleLines(ctx, s.title || " ", (px) => `${px}px ${DISPLAY}`, 70, 640);
  const lh = t.px * 1.02;
  if (t.lines.length === 2) y -= 4;
  ctx.fillStyle = RED;
  t.lines.forEach((l, i) => ctx.fillText(l, 540, y + t.px * 0.86 + i * lh));
  y += t.px * 0.86 + (t.lines.length - 1) * lh;
  if (lines.length) {
    const text = lines.join("  ·  ");
    fit(ctx, text, (px) => `600 ${px}px ${SANS}`, 22, 640, 14);
    ctx.fillStyle = INK2;
    ctx.fillText(text, 540, Math.min(y + 40, 1058));
  }
  ctx.textAlign = "left";

  // price badge on the arch's shoulder
  if (s.price) {
    const cx = 880, cy = 318, r = 108;
    ctx.fillStyle = RED_DEEP;
    ctx.beginPath(); ctx.arc(cx, cy, r + 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = CREAM;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = RED; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, r - 12, 0, Math.PI * 2); ctx.stroke();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = RED;
    const px = fit(ctx, s.price, (p) => `800 ${p}px ${SANS}`, 52, 168, 18);
    ctx.fillText(s.price, cx, cy + 6);
    ctx.font = `800 15px ${SANS}`;
    ctx.fillStyle = INK2;
    spaced(ctx, "PRICE", cx, cy - px / 2 - 14, 3, "center");
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  }
}

// ------------------------------------------------------------------ stats slide
function label(ctx: Ctx, text: string, x: number, y: number) {
  ctx.font = `800 17px ${SANS}`;
  ctx.fillStyle = RED;
  spaced(ctx, text.toUpperCase(), x, y, 3.6);
}

function meter(ctx: Ctx, x: number, y: number, w: number, name: string, value: number | null, steps: number, word: string) {
  ctx.font = `700 24px ${SANS}`;
  ctx.fillStyle = INK;
  ctx.fillText(name, x, y);
  ctx.textAlign = "right";
  ctx.font = `700 21px ${SANS}`;
  ctx.fillStyle = value == null ? MUTED : RED;
  ctx.fillText(value == null ? "—" : word, x + w, y);
  ctx.textAlign = "left";
  const gap = 8, sw = (w - gap * (steps - 1)) / steps, sy = y + 16;
  for (let i = 0; i < steps; i++) {
    const sx = x + i * (sw + gap);
    ctx.fillStyle = WHITE;
    roundRect(ctx, sx, sy, sw, 16, 8); ctx.fill();
    const f = value == null ? 0 : Math.max(0, Math.min(1, value - i));
    if (f > 0) {
      ctx.save();
      roundRect(ctx, sx, sy, sw, 16, 8); ctx.clip();
      ctx.fillStyle = RED;
      ctx.fillRect(sx, sy, sw * f, 16);
      ctx.restore();
    }
  }
}

function chips(ctx: Ctx, x: number, y: number, w: number, items: { text: string; on: boolean }[]) {
  const gap = 10, cw = (w - gap * (items.length - 1)) / items.length, h = 52;
  items.forEach((it, i) => {
    const cx = x + i * (cw + gap);
    ctx.fillStyle = it.on ? RED : WHITE;
    roundRect(ctx, cx, y, cw, h, 26); ctx.fill();
    ctx.font = `700 20px ${SANS}`;
    ctx.fillStyle = it.on ? WHITE : MUTED;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(it.text, cx + cw / 2, y + h / 2 + 1);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  });
}

function noteCard(ctx: Ctx, x: number, y: number, w: number, h: number, title: string, notes: string[], photos: Record<string, HTMLImageElement> = {}) {
  ctx.fillStyle = CREAM;
  archPath(ctx, x - 6, y - 6, w + 12, h + 6); ctx.fill();
  ctx.fillStyle = WHITE;
  archPath(ctx, x, y, w, h); ctx.fill();
  const cx = x + w / 2;
  ctx.font = `800 17px ${SANS}`;
  ctx.fillStyle = RED;
  spaced(ctx, title.toUpperCase(), cx, y + 92, 3.6, "center");
  ctx.beginPath(); ctx.arc(cx, y + 110, 3, 0, Math.PI * 2); ctx.fill();
  const shown = notes.slice(0, 5);
  const more = notes.length - shown.length;
  // one row per note: icon (or the team's photo) + name
  const r = 20, rowH = 46, left = x + 26, top = y + 126;
  shown.forEach((raw, i) => {
    const n = raw.replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase());
    const cy = top + i * rowH + r;
    drawNoteIcon(ctx, raw, left + r, cy, r, photos[noteSlug(raw)]);
    fit(ctx, n, (px) => `600 ${px}px ${SANS}`, 21, w - 60 - r * 2 - 12, 13);
    ctx.fillStyle = INK;
    ctx.textBaseline = "middle";
    ctx.fillText(n, left + r * 2 + 12, cy + 1);
    ctx.textBaseline = "alphabetic";
  });
  if (more > 0) {
    ctx.font = `600 17px ${SANS}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(`+ ${more} more`, left + r * 2 + 12, top + shown.length * rowH + 18);
  }
}

function drawStats(ctx: Ctx, s: Extract<Slide, { kind: "stats" }>) {
  const st: Stats = s.stats;
  ctx.fillStyle = CREAM_SOFT;
  ctx.fillRect(0, 0, SIZE, SIZE);
  // a big faint arch in the background
  ctx.fillStyle = "rgba(240,231,204,0.55)";
  archPath(ctx, 600, 40, 620, 1100); ctx.fill();

  drawLogo(ctx, RED, 1008, 64, 52, "right");

  // header
  if (s.brand) {
    ctx.font = `700 21px ${SANS}`;
    ctx.fillStyle = MUTED;
    spaced(ctx, s.brand.toUpperCase(), 72, 92, 4.5);
  }
  ctx.fillStyle = RED;
  const px = fit(ctx, s.title, (p) => `${p}px ${DISPLAY}`, 78, 780, 34);
  ctx.fillText(s.title, 68, 104 + px * 0.82);
  const sub = [st.year ? String(st.year) : "", genderLabel(st.gender), st.perfumers?.length ? `Nose: ${st.perfumers.slice(0, 2).join(" & ")}` : ""].filter(Boolean).join("  ·  ");
  if (sub) {
    fit(ctx, sub, (p) => `600 ${p}px ${SANS}`, 22, 936, 14);
    ctx.fillStyle = INK2;
    ctx.fillText(sub, 72, 104 + px * 0.82 + 44);
  }

  const top = 300;
  // scent profile
  label(ctx, "Scent profile", 72, top);
  const acc = st.accords.slice(0, 6);
  const max = Math.max(1, ...acc.map((a) => a[1]));
  acc.forEach(([name, v], i) => {
    const y = top + 24 + i * 60, w = 444, h = 46;
    ctx.fillStyle = WHITE;
    roundRect(ctx, 72, y, w, h, 23); ctx.fill();
    const fw = Math.max(h, (w * v) / max);
    const t = (i / Math.max(1, acc.length - 1)) * 0.55;
    const fill = mix(RED, "#e7b8b2", t);
    ctx.fillStyle = fill;
    roundRect(ctx, 72, y, fw, h, 23); ctx.fill();
    ctx.font = `700 21px ${SANS}`;
    const text = name.replace(/\b\w/g, (c) => c.toUpperCase());
    const tw = ctx.measureText(text).width;
    const inside = fw > tw + 44;
    ctx.fillStyle = inside ? (t < 0.38 ? WHITE : INK) : INK;
    ctx.textBaseline = "middle";
    ctx.fillText(text, inside ? 94 : 72 + fw + 14, y + h / 2 + 1);
    ctx.textBaseline = "alphabetic";
  });
  if (!acc.length) { ctx.font = `600 20px ${SANS}`; ctx.fillStyle = MUTED; ctx.fillText("—", 72, top + 60); }

  // performance + when to wear
  const rx = 564, rw = 444;
  label(ctx, "Performance", rx, top);
  meter(ctx, rx, top + 52, rw, "Longevity", st.longevity, 5, longevityLabel(st.longevity));
  meter(ctx, rx, top + 136, rw, "Projection", st.sillage, 4, sillageLabel(st.sillage));
  label(ctx, "Best worn", rx, top + 232);
  const seasons = st.seasons;
  const smax = seasons ? Math.max(...SEASONS.map(([k]) => seasons[k] || 0)) : 0;
  chips(ctx, rx, top + 250, rw, SEASONS.map(([k, l]) => ({ text: l, on: !!seasons && smax > 0 && (seasons[k] || 0) >= smax * 0.75 })));
  const dp = bestDaypart(st.daypart);
  chips(ctx, rx, top + 314, rw, [{ text: "Day", on: dp.day }, { text: "Night", on: dp.night }]);

  // notes, in arches
  const n = st.notes;
  const tiers = [["Top", n.top], ["Heart", n.heart], ["Base", n.base]] as const;
  const ny = 700, nh = 380;
  if (tiers.some(([, v]) => v.length)) {
    const cw = (936 - 2 * 24) / 3;
    tiers.forEach(([t, v], i) => noteCard(ctx, 72 + i * (cw + 24), ny, cw, nh, t, v, s.noteImages));
  } else if (n.all?.length) {
    noteCard(ctx, 72 + 936 / 2 - 200, ny, 400, nh, "Key notes", n.all, s.noteImages);
  }
}

// ------------------------------------------------------------------ public
export function renderSlide(s: Slide, canvas = document.createElement("canvas")) {
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.textBaseline = "alphabetic";
  if (s.kind === "hero") drawHero(ctx, s);
  else drawStats(ctx, s);
  return canvas;
}

export function toBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("render failed"))), "image/png"));
}

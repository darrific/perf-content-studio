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

// ------------------------------------------------------------------ animation
// The same drawing code makes the still slides and the video frames. A is how many seconds into its scene the slide
// is (Infinity for stills, where everything is fully in). BLEED extends the background above and below the square
// when a slide is placed in a 9:16 frame, so arches and backgrounds run off the edge instead of stopping at the square.
let A = Infinity;
let BLEED = { top: 0, bottom: 0 };
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const outCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const outBack = (x: number) => (x >= 1 ? 1 : 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2));
/** 0 → 1 progress of an animation starting `start` s into the scene and lasting `dur` s. */
const ev = (start: number, dur: number, f: (x: number) => number = outCubic) => (A === Infinity ? 1 : f(clamp01((A - start) / dur)));
const bottom = () => SIZE + BLEED.bottom;
function fillBg(ctx: Ctx, style: string | CanvasGradient) {
  ctx.fillStyle = style;
  ctx.fillRect(0, -BLEED.top, SIZE, SIZE + BLEED.top + BLEED.bottom);
}
/** Draws with opacity k, sliding up from dy px below as k goes 0 → 1. */
function fade(ctx: Ctx, k: number, dy: number, draw: () => void) {
  if (k <= 0) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, k);
  if (dy && k < 1) ctx.translate(0, dy * (1 - k));
  draw();
  ctx.restore();
}
/** Draws scaled by k around (cx, cy). */
function pop(ctx: Ctx, k: number, cx: number, cy: number, draw: () => void) {
  if (k <= 0) return;
  ctx.save();
  ctx.globalAlpha *= clamp01(k * 1.6);
  ctx.translate(cx, cy); ctx.scale(k, k); ctx.translate(-cx, -cy);
  draw();
  ctx.restore();
}

// ------------------------------------------------------------------ layout
// Instagram's profile grid shows posts as 3:4, cropping a square to its middle 810 px. Everything that matters on
// the first slide stays inside SAFE_L…SAFE_R so the logo and price survive the crop.
const SAFE_L = 165, SAFE_R = 915;
const M = 108; // side margin on the inside slides

function productImage(ctx: Ctx, img: HTMLImageElement, opaque: boolean | undefined, boxX: number, boxW: number, boxTop: number, boxBottom: number) {
  const k = Math.min(boxW / img.naturalWidth, (boxBottom - boxTop) / img.naturalHeight);
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  const x = boxX + (boxW - w) / 2, y = boxBottom - h;
  softShadow(ctx, boxX + boxW / 2, boxBottom + 4, Math.max(boxW * 0.4, w * 0.95), 46, 0.22);
  if (opaque) {
    // a photo with its own (non-white) background sits on a rounded card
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

/** The product, rising into place with a slow drift afterwards (video only). */
function productIn(ctx: Ctx, start: number, img: HTMLImageElement, opaque: boolean | undefined, boxX: number, boxW: number, boxTop: number, boxBottom: number) {
  const k = ev(start, 1.0);
  fade(ctx, k, 70, () => {
    if (A !== Infinity) {
      // gentle push-in once it has landed
      const z = 1 + 0.035 * clamp01((A - start - 1) / 5);
      const cx = boxX + boxW / 2;
      ctx.translate(cx, boxBottom); ctx.scale(z, z); ctx.translate(-cx, -boxBottom);
    }
    productImage(ctx, img, opaque, boxX, boxW, boxTop, boxBottom);
  });
}

// ------------------------------------------------------------------ hero / photo slide
function drawHero(ctx: Ctx, s: Extract<Slide, { kind: "hero" }>) {
  // red ground with a soft glow behind the arch
  const g = ctx.createRadialGradient(540, 420, 60, 540, 520, 820);
  g.addColorStop(0, "#c8323f");
  g.addColorStop(1, RED_DEEP);
  fillBg(ctx, g);

  // the arch: cream ring, white inside (with faint echoes); it rises into place
  const ax = 200, ay = 236, aw = 680, ah = bottom() - ay;
  const rise = ev(0, 1.1);
  ctx.save();
  ctx.translate(0, (1 - rise) * (SIZE - ay + 60));
  ctx.strokeStyle = "rgba(240,231,204,0.10)";
  ctx.lineWidth = 2;
  for (const d of [66, 132]) { archPath(ctx, ax - d, ay - d, aw + d * 2, ah + d * 2); ctx.stroke(); }
  ctx.fillStyle = CREAM;
  archPath(ctx, ax - 18, ay - 18, aw + 36, ah + 36); ctx.fill();
  ctx.fillStyle = WHITE;
  archPath(ctx, ax, ay, aw, ah); ctx.fill();
  ctx.restore();

  fade(ctx, ev(0.15, 0.7), -16, () => drawLogo(ctx, CREAM, SAFE_L, 70, 64));
  if (s.tag && !s.price) {
    fade(ctx, ev(0.25, 0.7), -16, () => {
      ctx.font = `800 18px ${SANS}`;
      ctx.fillStyle = CREAM;
      ctx.textBaseline = "middle";
      const t = s.tag!.toUpperCase();
      fit(ctx, t, (px) => `800 ${px}px ${SANS}`, 18, SAFE_R - SAFE_L - 190 - t.length * 3.2, 12);
      spaced(ctx, t, SAFE_R, 104, 3.2, "right");
      ctx.textBaseline = "alphabetic";
    });
  }

  // product
  const lines = s.lines?.filter(Boolean) ?? [];
  const boxBottom = lines.length ? 812 : 842;
  if (s.image) productIn(ctx, 0.55, s.image, s.opaque, 252, 576, s.price ? 340 : 320, boxBottom);

  // names, inside the bottom of the arch
  ctx.textAlign = "center";
  let y = boxBottom + 58;
  if (s.brand) {
    const by = y;
    fade(ctx, ev(0.9, 0.7), 24, () => {
      fit(ctx, s.brand.toUpperCase(), (px) => `700 ${px}px ${SANS}`, 21, 520, 14);
      ctx.fillStyle = MUTED;
      spaced(ctx, s.brand.toUpperCase(), 540, by, 4.5, "center");
    });
    y += 18;
  }
  const t = titleLines(ctx, s.title || " ", (px) => `${px}px ${DISPLAY}`, 68, 600);
  const lh = t.px * 1.02;
  if (t.lines.length === 2) y -= 4;
  const ty = y;
  fade(ctx, ev(1.0, 0.8), 30, () => {
    ctx.font = `${t.px}px ${DISPLAY}`;
    ctx.fillStyle = RED;
    t.lines.forEach((l, i) => ctx.fillText(l, 540, ty + t.px * 0.86 + i * lh));
  });
  y += t.px * 0.86 + (t.lines.length - 1) * lh;
  if (lines.length) {
    const ly = Math.min(y + 40, 1058);
    fade(ctx, ev(1.25, 0.7), 20, () => {
      const text = lines.join("  ·  ");
      fit(ctx, text, (px) => `600 ${px}px ${SANS}`, 22, 600, 13);
      ctx.fillStyle = INK2;
      ctx.fillText(text, 540, ly);
    });
  }
  ctx.textAlign = "left";

  if (s.swipe) swipeHint(ctx, s.swipe);

  // price badge on the arch's shoulder, inside the grid's safe area
  if (s.price) {
    const r = 136, cx = SAFE_R - r - 12, cy = 302;
    pop(ctx, ev(1.35, 0.75, outBack), cx, cy, () => {
      ctx.fillStyle = RED_DEEP;
      ctx.beginPath(); ctx.arc(cx, cy, r + 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = CREAM;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = RED; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy, r - 14, 0, Math.PI * 2); ctx.stroke();
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = RED;
      const px = fit(ctx, s.price!, (p) => `800 ${p}px ${SANS}`, 74, 212, 22);
      ctx.fillText(s.price!, cx, cy + 10);
      ctx.font = `800 19px ${SANS}`;
      ctx.fillStyle = INK2;
      spaced(ctx, "PRICE", cx, cy - px / 2 - 16, 3.6, "center");
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    });
  }
}

/** "Swipe for more  →" in an outlined pill, top right, level with the logo; inside the grid's safe area. */
function swipeHint(ctx: Ctx, text: string) {
  const t = text.trim().toUpperCase();
  if (!t) return;
  const h = 62, r = 22, gap = 16, padL = 28, padR = 9, cy = 104, maxW = SAFE_R - (SAFE_L + 185);
  const font = (px: number) => `800 ${px}px ${SANS}`;
  const spacing = 2.8;
  let px = 20;
  ctx.font = font(px);
  const width = () => [...t].reduce((a, c) => a + ctx.measureText(c).width, 0) + spacing * (t.length - 1);
  while (px > 11 && padL + width() + gap + r * 2 + padR > maxW) { px--; ctx.font = font(px); }
  const w = padL + width() + gap + r * 2 + padR, x = SAFE_R - w;
  // in video: fades in once the slide has settled, then the arrow keeps nudging right
  const nudge = A === Infinity ? 0 : Math.max(0, Math.sin((A - 2) * Math.PI * 1.4)) * 6 * clamp01(A - 2);
  fade(ctx, ev(1.9, 0.6), 0, () => {
    ctx.save();
    ctx.translate((1 - ev(1.9, 0.6)) * 30, 0);
    ctx.strokeStyle = CREAM; ctx.lineWidth = 2;
    roundRect(ctx, x, cy - h / 2, w, h, h / 2); ctx.stroke();
    ctx.fillStyle = CREAM;
    ctx.textBaseline = "middle";
    spaced(ctx, t, x + padL, cy + 1, spacing);
    ctx.textBaseline = "alphabetic";
    const ax = x + w - padR - r + nudge;
    ctx.beginPath(); ctx.arc(ax, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = RED; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(ax - 9, cy); ctx.lineTo(ax + 8, cy);
    ctx.moveTo(ax + 1, cy - 7); ctx.lineTo(ax + 8, cy); ctx.lineTo(ax + 1, cy + 7);
    ctx.stroke();
    ctx.restore();
  });
}

// ------------------------------------------------------------------ shared stat blocks
function label(ctx: Ctx, text: string, x: number, y: number, start = 0) {
  fade(ctx, ev(start, 0.6), 14, () => {
    ctx.font = `800 17px ${SANS}`;
    ctx.fillStyle = RED;
    spaced(ctx, text.toUpperCase(), x, y, 3.6);
  });
}

function meter(ctx: Ctx, x: number, y: number, w: number, name: string, value: number | null, steps: number, word: string, start = 0) {
  fade(ctx, ev(start, 0.5), 14, () => {
    ctx.font = `700 24px ${SANS}`;
    ctx.fillStyle = INK;
    ctx.fillText(name, x, y);
    ctx.textAlign = "right";
    ctx.font = `700 21px ${SANS}`;
    ctx.fillStyle = value == null ? MUTED : RED;
    ctx.fillText(value == null ? "—" : word, x + w, y);
    ctx.textAlign = "left";
    const fill = (value ?? 0) * ev(start + 0.2, 1.3);
    const gap = 8, sw = (w - gap * (steps - 1)) / steps, sy = y + 16;
    for (let i = 0; i < steps; i++) {
      const sx = x + i * (sw + gap);
      ctx.fillStyle = WHITE;
      roundRect(ctx, sx, sy, sw, 16, 8); ctx.fill();
      const f = Math.max(0, Math.min(1, fill - i));
      if (f > 0) {
        ctx.save();
        roundRect(ctx, sx, sy, sw, 16, 8); ctx.clip();
        ctx.fillStyle = RED;
        ctx.fillRect(sx, sy, sw * f, 16);
        ctx.restore();
      }
    }
  });
}

function chips(ctx: Ctx, x: number, y: number, w: number, items: { text: string; on: boolean }[], h = 52, font = 20, start = 0) {
  const gap = 10, cw = (w - gap * (items.length - 1)) / items.length;
  items.forEach((it, i) => {
    const cx = x + i * (cw + gap);
    pop(ctx, ev(start + i * 0.08, 0.5, outBack), cx + cw / 2, y + h / 2, () => {
      ctx.fillStyle = it.on ? RED : WHITE;
      roundRect(ctx, cx, y, cw, h, h / 2); ctx.fill();
      ctx.fillStyle = it.on ? WHITE : MUTED;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      fit(ctx, it.text, (p) => `700 ${p}px ${SANS}`, font, cw - 12, 11);
      ctx.fillText(it.text, cx + cw / 2, y + h / 2 + 1);
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    });
  });
}

function seasonChips(st: Stats) {
  const seasons = st.seasons;
  const smax = seasons ? Math.max(...SEASONS.map(([k]) => seasons[k] || 0)) : 0;
  return SEASONS.map(([k, l]) => ({ text: l, on: !!seasons && smax > 0 && (seasons[k] || 0) >= smax * 0.75 }));
}

function accordBars(ctx: Ctx, accords: [string, number][], x: number, y: number, w: number, count: number, h: number, gap: number, start = 0) {
  const acc = accords.slice(0, count);
  const max = Math.max(1, ...acc.map((a) => a[1]));
  acc.forEach(([name, v], i) => {
    const by = y + i * (h + gap);
    const k = ev(start + i * 0.12, 1.0);
    fade(ctx, clamp01(k * 3), 0, () => {
      ctx.fillStyle = WHITE;
      roundRect(ctx, x, by, w, h, h / 2); ctx.fill();
      const full = Math.max(h, (w * v) / max);
      const fw = h + (full - h) * k;
      const t = (i / Math.max(1, acc.length - 1)) * 0.55;
      ctx.fillStyle = mix(RED, "#e7b8b2", t);
      roundRect(ctx, x, by, fw, h, h / 2); ctx.fill();
      ctx.font = `700 ${Math.round(h * 0.46)}px ${SANS}`;
      const text = name.replace(/\b\w/g, (c) => c.toUpperCase());
      const tw = ctx.measureText(text).width;
      const inside = full > tw + 44;
      ctx.globalAlpha *= clamp01(k * 1.5);
      ctx.fillStyle = inside ? (t < 0.38 ? WHITE : INK) : INK;
      ctx.textBaseline = "middle";
      ctx.fillText(text, inside ? x + 22 : x + fw + 14, by + h / 2 + 1);
      ctx.textBaseline = "alphabetic";
    });
  });
  if (!acc.length) { ctx.font = `600 20px ${SANS}`; ctx.fillStyle = MUTED; ctx.fillText("—", x, y + 30); }
}

const tidy = (n: string) => n.replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase());

function noteCard(ctx: Ctx, x: number, y: number, w: number, h: number, title: string, notes: string[], photos: Record<string, HTMLImageElement> = {}, start = 0) {
  fade(ctx, ev(start, 0.9), 120, () => {
    ctx.fillStyle = CREAM;
    archPath(ctx, x - 6, y - 6, w + 12, h + 6); ctx.fill();
    ctx.fillStyle = WHITE;
    archPath(ctx, x, y, w, h); ctx.fill();
    const cx = x + w / 2;
    ctx.font = `800 17px ${SANS}`;
    ctx.fillStyle = RED;
    spaced(ctx, title.toUpperCase(), cx, y + 88, 3.6, "center");
    ctx.beginPath(); ctx.arc(cx, y + 106, 3, 0, Math.PI * 2); ctx.fill();
  });
  const shown = notes.slice(0, 5);
  const more = notes.length - shown.length;
  // one row per note: icon (or the team's photo) + name
  const r = 19, rowH = 45, left = x + 20, top = y + 122;
  shown.forEach((raw, i) => {
    fade(ctx, ev(start + 0.45 + i * 0.1, 0.5), 14, () => {
      const n = tidy(raw);
      const cy = top + i * rowH + r;
      drawNoteIcon(ctx, raw, left + r, cy, r, photos[noteSlug(raw)]);
      fit(ctx, n, (px) => `600 ${px}px ${SANS}`, 20, w - 40 - r * 2 - 10, 12);
      ctx.fillStyle = INK;
      ctx.textBaseline = "middle";
      ctx.fillText(n, left + r * 2 + 10, cy + 1);
      ctx.textBaseline = "alphabetic";
    });
  });
  if (more > 0) {
    fade(ctx, ev(start + 0.45 + shown.length * 0.1, 0.5), 10, () => {
      ctx.font = `600 17px ${SANS}`;
      ctx.fillStyle = MUTED;
      ctx.fillText(`+ ${more} more`, left + r * 2 + 10, top + shown.length * rowH + 16);
    });
  }
}

function header(ctx: Ctx, brand: string, title: string, top: number, maxW: number, maxPx: number, start = 0) {
  if (brand) {
    fade(ctx, ev(start, 0.6), 16, () => {
      ctx.font = `700 20px ${SANS}`;
      ctx.fillStyle = MUTED;
      spaced(ctx, brand.toUpperCase(), M, top, 4.5);
    });
  }
  const px = fit(ctx, title, (p) => `${p}px ${DISPLAY}`, maxPx, maxW, 30);
  const y = top + 12 + px * 0.82;
  fade(ctx, ev(start + 0.1, 0.8), 26, () => {
    ctx.font = `${px}px ${DISPLAY}`;
    ctx.fillStyle = RED;
    ctx.fillText(title, M - 4, y);
  });
  return y;
}

// ------------------------------------------------------------------ stats slide
function drawStats(ctx: Ctx, s: Extract<Slide, { kind: "stats" }>) {
  const st: Stats = s.stats;
  const W = SIZE - M * 2;
  fillBg(ctx, CREAM_SOFT);
  // a big faint arch in the background
  ctx.fillStyle = "rgba(240,231,204,0.55)";
  archPath(ctx, 600, 40 + (1 - ev(0, 1.4)) * 300, 620, 1100 + BLEED.bottom); ctx.fill();

  fade(ctx, ev(0.05, 0.6), -14, () => drawLogo(ctx, RED, SIZE - M, 66, 50, "right"));
  const hy = header(ctx, s.brand, s.title, 94, W - 170, 74, 0.1);
  const sub = [st.year ? String(st.year) : "", genderLabel(st.gender), st.perfumers?.length ? `Nose: ${st.perfumers.slice(0, 2).join(" & ")}` : ""].filter(Boolean).join("  ·  ");
  if (sub) {
    fade(ctx, ev(0.35, 0.6), 14, () => {
      fit(ctx, sub, (p) => `600 ${p}px ${SANS}`, 21, W, 13);
      ctx.fillStyle = INK2;
      ctx.fillText(sub, M, hy + 42);
    });
  }

  const top = 300, gap = 44, cw = (W - gap) / 2, rx = M + cw + gap;
  label(ctx, "Scent profile", M, top, 0.5);
  accordBars(ctx, st.accords, M, top + 24, cw, 6, 46, 14, 0.6);

  label(ctx, "Performance", rx, top, 0.7);
  meter(ctx, rx, top + 52, cw, "Longevity", st.longevity, 5, longevityLabel(st.longevity), 0.85);
  meter(ctx, rx, top + 136, cw, "Projection", st.sillage, 4, sillageLabel(st.sillage), 1.05);
  label(ctx, "Best worn", rx, top + 232, 1.3);
  chips(ctx, rx, top + 250, cw, seasonChips(st), 52, 19, 1.4);
  const dp = bestDaypart(st.daypart);
  chips(ctx, rx, top + 314, cw, [{ text: "Day", on: dp.day }, { text: "Night", on: dp.night }], 52, 19, 1.7);

  // notes, in arches
  const n = st.notes;
  const tiers = [["Top", n.top], ["Heart", n.heart], ["Base", n.base]] as const;
  const ny = 704, nh = bottom() - 704;
  if (tiers.some(([, v]) => v.length)) {
    const g = 20, w = (W - 2 * g) / 3;
    tiers.forEach(([t, v], i) => noteCard(ctx, M + i * (w + g), ny, w, nh, t, v, s.noteImages, 1.6 + i * 0.25));
  } else if (n.all?.length) {
    noteCard(ctx, SIZE / 2 - 190, ny, 380, nh, "Key notes", n.all, s.noteImages, 1.6);
  }
}

// ------------------------------------------------------------------ combined slide (photo + stats)
function drawCombo(ctx: Ctx, s: Extract<Slide, { kind: "combo" }>) {
  const st = s.stats;
  fillBg(ctx, CREAM_SOFT);

  fade(ctx, ev(0.05, 0.6), -14, () => drawLogo(ctx, RED, SIZE - M, 64, 48, "right"));
  let top = 92;
  if (s.tag) {
    fade(ctx, ev(0.05, 0.6), 12, () => {
      ctx.font = `800 16px ${SANS}`;
      ctx.fillStyle = RED;
      spaced(ctx, s.tag!.toUpperCase(), M, 86, 3.2);
    });
    top += 34;
  }
  header(ctx, s.brand, s.title, top, SIZE - M * 2 - 170, 64, 0.15);

  // left: the product in an arch that hugs it, so a wide, short bottle doesn't leave empty white space above it
  const ax = M, aw = 352, pad = 24, boxBottom = 1000, tallest = 262;
  let ay = tallest;
  if (s.image) {
    const k = Math.min((aw - pad * 2) / s.image.naturalWidth, (boxBottom - tallest - 96) / s.image.naturalHeight);
    const imgTop = boxBottom - s.image.naturalHeight * k;
    ay = Math.max(tallest, Math.min(560, imgTop - 118));
  }
  const rise = ev(0, 1.1);
  ctx.save();
  ctx.translate(0, (1 - rise) * (SIZE - ay + 60));
  ctx.fillStyle = CREAM;
  archPath(ctx, ax - 12, ay - 12, aw + 24, bottom() - ay + 12); ctx.fill();
  ctx.fillStyle = WHITE;
  archPath(ctx, ax, ay, aw, bottom() - ay); ctx.fill();
  ctx.restore();
  if (s.image) productIn(ctx, 0.5, s.image, s.opaque, ax + pad, aw - pad * 2, Math.min(ay + 96, boxBottom - 100), boxBottom);

  // right: the stats
  const rx = ax + aw + 48, rw = SIZE - M - rx;
  let y = 300;
  label(ctx, "Scent profile", rx, y, 0.7);
  accordBars(ctx, st.accords, rx, y + 18, rw, 4, 40, 11, 0.8);
  y = 556;
  label(ctx, "Performance", rx, y, 1.1);
  meter(ctx, rx, y + 42, rw, "Longevity", st.longevity, 5, longevityLabel(st.longevity), 1.2);
  meter(ctx, rx, y + 112, rw, "Projection", st.sillage, 4, sillageLabel(st.sillage), 1.4);
  y = 738;
  label(ctx, "Best worn", rx, y, 1.6);
  const dp = bestDaypart(st.daypart);
  chips(ctx, rx, y + 16, rw, seasonChips(st), 42, 17, 1.7);
  chips(ctx, rx, y + 66, rw, [{ text: "Day", on: dp.day }, { text: "Night", on: dp.night }], 42, 17, 2.0);
  y = 896;
  label(ctx, "Key notes", rx, y, 2.1);
  // first notes of each tier, top → heart → base
  const n = st.notes;
  const tiers = [n.top, n.heart, n.base];
  const picks: string[] = [];
  for (let i = 0; picks.length < 6 && i < 6; i++) for (const t of tiers) if (t[i] && picks.length < 6) picks.push(t[i]);
  if (!picks.length) picks.push(...(n.all ?? []).slice(0, 6));
  const colW = rw / 3, r = 17;
  picks.forEach((raw, i) => {
    const cx = rx + (i % 3) * colW, cy = y + 32 + Math.floor(i / 3) * 46;
    pop(ctx, ev(2.2 + i * 0.1, 0.5, outBack), cx + r, cy, () => {
      drawNoteIcon(ctx, raw, cx + r, cy, r, s.noteImages?.[noteSlug(raw)]);
      fit(ctx, tidy(raw), (px) => `600 ${px}px ${SANS}`, 18, colW - r * 2 - 18, 11);
      ctx.fillStyle = INK;
      ctx.textBaseline = "middle";
      ctx.fillText(tidy(raw), cx + r * 2 + 8, cy + 1);
      ctx.textBaseline = "alphabetic";
    });
  });
}

// ------------------------------------------------------------------ public
function draw(ctx: Ctx, s: Slide) {
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  if (s.kind === "hero") drawHero(ctx, s);
  else if (s.kind === "combo") drawCombo(ctx, s);
  else drawStats(ctx, s);
}

export function renderSlide(s: Slide, canvas = document.createElement("canvas")) {
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, SIZE, SIZE);
  draw(ctx, s);
  return canvas;
}

/**
 * Draws a slide `t` seconds into its entrance animation, with its top-left corner at (0, offsetY) of a canvas
 * `height` px tall (1080 for square video, 1920 for 9:16). The background runs off the top and bottom.
 */
export function drawSlideAt(ctx: Ctx, s: Slide, t: number, offsetY = 0, height = SIZE) {
  A = t;
  BLEED = { top: offsetY, bottom: height - SIZE - offsetY };
  ctx.save();
  ctx.translate(0, offsetY);
  try { draw(ctx, s); } finally {
    ctx.restore();
    A = Infinity;
    BLEED = { top: 0, bottom: 0 };
  }
}

export function toBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("render failed"))), "image/png"));
}

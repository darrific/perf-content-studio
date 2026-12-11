// Turns a post's slides into an animated MP4: each slide animates in, holds, then crossfades into the next.
// Frames are drawn one at a time and encoded in the browser (WebCodecs via mediabunny), so the video never drops
// frames and is made faster than it plays. Browsers without WebCodecs fall back to recording the canvas live.
import { drawSlideAt, prepare, SIZE } from "./render";
import type { Slide } from "./types";

export type VideoFormat = "reel" | "square";
export const FORMATS: Record<VideoFormat, { w: number; h: number; label: string }> = {
  reel: { w: 1080, h: 1920, label: "Reel 9:16" },
  square: { w: 1080, h: 1080, label: "Square 1:1" },
};

const FPS = 30;
const FADE = 0.5; // crossfade between slides, seconds

export const MIN_SECONDS = 1.5, MAX_SECONDS = 15;

/** How long a slide is shown by default, in seconds (the crossfade into the next slide is on top of this). */
export function defaultSeconds(s: Slide) {
  if (s.kind === "hero") return s.price || s.lines?.length ? 3 : 2.5;
  return s.kind === "combo" ? 4.5 : 5;
}

/** How long each kind of slide takes to animate fully in, at normal speed. */
function entrance(s: Slide) {
  return s.kind === "hero" ? 2.1 : s.kind === "combo" ? 3.2 : 3.6;
}

interface Scene { slide: Slide; start: number; end: number; speed: number }

/** Lays the slides end to end. `seconds[i]` overrides slide i's length; a slide too short for its entrance animates faster. */
export function timeline(slides: Slide[], seconds: (number | undefined)[] = []) {
  const scenes: Scene[] = [];
  let t = 0;
  slides.forEach((slide, i) => {
    const d = Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, seconds[i] ?? defaultSeconds(slide)));
    const last = i === slides.length - 1;
    // leave at least ~0.5 s of stillness before the next slide starts fading in
    const speed = Math.max(1, entrance(slide) / Math.max(0.6, d - 0.5));
    scenes.push({ slide, start: t, end: t + d + (last ? 0 : FADE), speed });
    t += d;
  });
  return { scenes, duration: t };
}

/** Draws the frame at time t (seconds). */
function frame(ctx: CanvasRenderingContext2D, scenes: Scene[], t: number, h: number) {
  // in 9:16 the square sits high: just below Instagram's top bar, leaving the bottom (under the caption and buttons
  // Instagram lays over it) to the arch running off the edge
  const oy = h === SIZE ? 0 : 200;
  const i = Math.max(0, scenes.findIndex((s) => t < s.end));
  const cur = scenes[i];
  ctx.globalAlpha = 1;
  drawSlideAt(ctx, cur.slide, (t - cur.start) * cur.speed, oy, h);
  const next = scenes[i + 1];
  if (next && t >= next.start) {
    ctx.globalAlpha = Math.min(1, (t - next.start) / FADE);
    drawSlideAt(ctx, next.slide, (t - next.start) * next.speed, oy, h);
    ctx.globalAlpha = 1;
  }
}

export interface VideoResult { blob: Blob; ext: "mp4" | "webm"; duration: number }

export async function makeVideo(slides: Slide[], format: VideoFormat, onProgress: (p: number) => void, seconds: (number | undefined)[] = []): Promise<VideoResult> {
  if (!slides.length) throw new Error("No slides to animate yet.");
  await prepare();
  const { w, h } = FORMATS[format];
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const { scenes, duration } = timeline(slides, seconds);

  const mb = await import("mediabunny");
  if (typeof VideoEncoder !== "undefined" && (await mb.canEncodeVideo("avc", { width: w, height: h, bitrate: 10e6 }).catch(() => false))) {
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
    const source = new mb.CanvasSource(canvas, { codec: "avc", bitrate: 10e6, keyFrameInterval: 2 });
    output.addVideoTrack(source, { frameRate: FPS });
    await output.start();
    const frames = Math.ceil(duration * FPS);
    for (let n = 0; n < frames; n++) {
      frame(ctx, scenes, n / FPS, h);
      await source.add(n / FPS, 1 / FPS);
      if (n % 10 === 0) { onProgress(n / frames); await new Promise((r) => setTimeout(r, 0)); }
    }
    await output.finalize();
    onProgress(1);
    return { blob: new Blob([output.target.buffer!], { type: "video/mp4" }), ext: "mp4", duration };
  }
  return record(canvas, ctx, scenes, duration, h, onProgress);
}

/** Fallback: play the animation in real time and record the canvas. */
function record(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, scenes: Scene[], duration: number, h: number, onProgress: (p: number) => void): Promise<VideoResult> {
  const type = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
  if (!type) return Promise.reject(new Error("This browser can't make videos. Try Safari or Chrome."));
  return new Promise((resolve, reject) => {
    const rec = new MediaRecorder(canvas.captureStream(FPS), { mimeType: type, videoBitsPerSecond: 10e6 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onerror = () => reject(new Error("Recording failed."));
    rec.onstop = () => resolve({ blob: new Blob(chunks, { type: type.split(";")[0] }), ext: type.includes("mp4") ? "mp4" : "webm", duration });
    frame(ctx, scenes, 0, h);
    rec.start(500);
    const t0 = performance.now();
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      frame(ctx, scenes, Math.min(t, duration - 1e-3), h);
      onProgress(Math.min(1, t / duration));
      if (t < duration) requestAnimationFrame(tick);
      else rec.stop();
    };
    requestAnimationFrame(tick);
  });
}

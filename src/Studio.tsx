import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { loadImage, prepare, renderSlide, toBlob } from "./render";
import { defaultSeconds, FORMATS, makeVideo as encodeVideo, MAX_SECONDS, MIN_SECONDS, timeline, type VideoFormat } from "./video";
import { captionStats, emptyStats, hasStats, longevityLabel, sillageLabel, SEASONS } from "./stats";
import { drawNoteIcon, noteSlug } from "./notes";
import type { Perfume, PhotoKind, SetInfo, Shot, Slide, Stats } from "./types";

const uid = () => Math.random().toString(36).slice(2, 10);
const newPerfume = (): Perfume => ({ key: uid(), name: "", brand: "", link: "", price: "", photos: [], stats: null, statsState: "idle" });

interface Post { kind: "single" | "set"; single: Perfume; set: SetInfo; direction: string }
const initial = (): Post => ({ kind: "single", single: newPerfume(), set: { name: "", price: "", photos: [], items: [newPerfume(), newPerfume()], layout: "combined" }, direction: "" });

const mapShots = (p: Post, f: (s: Shot) => Shot): Post => ({
  ...p,
  single: { ...p.single, photos: p.single.photos.map(f) },
  set: { ...p.set, photos: p.set.photos.map(f), items: p.set.items.map((i) => ({ ...i, photos: i.photos.map(f) })) },
});

/** "450" → "$450"; anything with its own currency is left as typed. */
const fmtPrice = (s: string) => { const t = s.trim(); return /^\d[\d,.]*$/.test(t) ? `$${t}` : t; };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "post";

/** The Fragrantica id of a perfume, from its stats or its link. */
export const fragranticaId = (x: Perfume) => x.stats?.id ?? (Number(x.link.match(/-(\d+)\.html/i)?.[1]) || undefined);

// Fragrantica bottle photos, fetched (through our server) at most once per perfume
const fallbackCache = new Map<number, Promise<{ img: HTMLImageElement; kind: PhotoKind } | null>>();
function fallbackPhoto(id: number) {
  let p = fallbackCache.get(id);
  if (!p) {
    p = api.fragranticaPhoto(id).then(async ({ blob, kind }) => ({ img: await loadImage(URL.createObjectURL(blob)), kind })).catch(() => null);
    fallbackCache.set(id, p);
  }
  return p;
}

/** Note photos the team has uploaded: which notes have one, and a version that changes on every upload. */
interface NoteLib { has: Set<string>; v: number; refresh: () => void }
const NoteLibCtx = createContext<NoteLib>({ has: new Set(), v: 0, refresh: () => {} });
const noteUrl = (slug: string, v: number) => `/api/notes/${slug}?v=${v}`;

/** The "swipe for more" hint on the first slide; remembered on this device. */
interface Swipe { on: boolean; text: string }
const SWIPE_KEY = "perf-studio-swipe";
const loadSwipe = (): Swipe => {
  try { const v = JSON.parse(localStorage.getItem(SWIPE_KEY) || ""); if (typeof v?.on === "boolean" && typeof v?.text === "string") return v; } catch { /* default */ }
  return { on: false, text: "Swipe for more" };
};

export default function Studio({ user, onOut }: { user: string; onOut: () => void }) {
  const [post, setPost] = useState<Post>(initial);
  const postRef = useRef(post);
  postRef.current = post;
  const [swipe, setSwipeState] = useState<Swipe>(loadSwipe);
  const swipeRef = useRef(swipe);
  swipeRef.current = swipe;
  const setSwipe = (patch: Partial<Swipe>) => setSwipeState((s) => {
    const next = { ...s, ...patch };
    try { localStorage.setItem(SWIPE_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });

  const [noteHas, setNoteHas] = useState<Set<string>>(new Set());
  const [noteV, setNoteV] = useState(0);
  const refreshNotes = useCallback(() => {
    api.notes().then((r) => { setNoteHas(new Set(r.notes)); setNoteV((v) => v + 1); }).catch(() => {});
  }, []);
  useEffect(refreshNotes, [refreshNotes]);
  const noteRef = useRef({ has: noteHas, v: noteV });
  noteRef.current = { has: noteHas, v: noteV };

  // ---------------------------------------------------------------- photos
  const process = useCallback(async (shot: Shot) => {
    setPost((p) => mapShots(p, (s) => (s.id === shot.id ? { ...s, status: "working", error: undefined } : s)));
    try {
      const { blob, kind } = await api.photo(shot.file);
      const url = URL.createObjectURL(blob);
      setPost((p) => mapShots(p, (s) => {
        if (s.id !== shot.id) return s;
        if (s.cut) URL.revokeObjectURL(s.cut);
        return { ...s, cut: url, kind, status: "done" };
      }));
    } catch (e: any) {
      setPost((p) => mapShots(p, (s) => (s.id === shot.id ? { ...s, status: "error", error: e.message } : s)));
    }
  }, []);

  const addFiles = (files: FileList | null): Shot[] => {
    const shots = [...(files || [])].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name))
      .map((file) => ({ id: uid(), file, preview: URL.createObjectURL(file), status: "working" as const }));
    // run after state has the shots
    setTimeout(() => shots.forEach((s) => process(s)), 0);
    return shots;
  };

  // ---------------------------------------------------------------- updates
  const setSingle = (patch: Partial<Perfume>) => setPost((p) => ({ ...p, single: { ...p.single, ...patch } }));
  const setSetInfo = (patch: Partial<SetInfo>) => setPost((p) => ({ ...p, set: { ...p.set, ...patch } }));
  const setItem = (key: string, patch: Partial<Perfume> | ((x: Perfume) => Partial<Perfume>)) =>
    setPost((p) => ({ ...p, set: { ...p.set, items: p.set.items.map((i) => (i.key === key ? { ...i, ...(typeof patch === "function" ? patch(i) : patch) } : i)) } }));

  const patchPerfume = (key: string, patch: Partial<Perfume> | ((x: Perfume) => Partial<Perfume>)) => {
    setPost((p) => {
      if (p.single.key === key) return { ...p, single: { ...p.single, ...(typeof patch === "function" ? patch(p.single) : patch) } };
      return p;
    });
    setItem(key, patch);
  };

  const fetchStats = async (key: string, link: string) => {
    if (!link.trim()) return;
    patchPerfume(key, { statsState: "loading", statsError: undefined });
    try {
      const s = await api.stats(link);
      patchPerfume(key, (x) => ({ stats: s, statsState: "ok", name: x.name || s.name || "", brand: x.brand || s.brand || "" }));
    } catch (e: any) {
      const g = e.body?.guess;
      patchPerfume(key, (x) => ({
        statsState: "error", statsError: e.message, stats: x.stats ?? emptyStats(),
        name: x.name || (g?.name ?? ""), brand: x.brand || (g?.brand ?? ""),
      }));
    }
  };

  // ---------------------------------------------------------------- slides
  const [slides, setSlides] = useState<{ key: string; url: string; blob: Blob; name: string; slide: Slide }[]>([]);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState("");
  const shotsDone = (list: Shot[]) => list.every((s) => s.status !== "working");

  const build = async (p: Post): Promise<{ slide: Slide; name: string }[]> => {
    type Pic = { image?: HTMLImageElement; opaque?: boolean };
    const pic = async (s?: Shot): Promise<Pic> => (s?.cut ? { image: await loadImage(s.cut), opaque: s.kind === "photo" } : {});
    /** The main photo: the first one uploaded, or else Fragrantica's bottle photo. */
    const mainPic = async (x: Perfume): Promise<Pic> => {
      if (x.photos[0]) return pic(x.photos[0]);
      const id = fragranticaId(x);
      const f = id ? await fallbackPhoto(id) : null;
      return f ? { image: f.img, opaque: f.kind === "photo" } : {};
    };
    const noteImagesFor = async (st: Stats) => {
      const { has, v } = noteRef.current;
      const n = st.notes;
      const out: Record<string, HTMLImageElement> = {};
      await Promise.all([...n.top, ...n.heart, ...n.base, ...(n.all ?? [])].map(noteSlug).filter((k) => has.has(k)).map(async (k) => {
        try { out[k] = await loadImage(noteUrl(k, v)); } catch { /* icon instead */ }
      }));
      return out;
    };

    const out: { slide: Slide; name: string }[] = [];
    const perfumeSlides = async (x: Perfume, price: string | undefined, tag?: string, combined = false) => {
      const title = x.name || "Untitled";
      const main = await mainPic(x);
      if (combined && hasStats(x.stats)) {
        out.push({ name: x.name, slide: { kind: "combo", key: `${x.key}-combo`, ...main, title, brand: x.brand, tag, stats: x.stats, noteImages: await noteImagesFor(x.stats) } });
      } else {
        out.push({ name: x.name, slide: { kind: "hero", key: `${x.key}-hero`, ...main, title, brand: x.brand, price: price ? fmtPrice(price) : undefined, tag } });
        if (hasStats(x.stats)) out.push({ name: `${x.name}-notes`, slide: { kind: "stats", key: `${x.key}-stats`, title, brand: x.brand, stats: x.stats, noteImages: await noteImagesFor(x.stats) } });
      }
      for (const s of x.photos.slice(1)) out.push({ name: x.name, slide: { kind: "hero", key: `${x.key}-${s.id}`, ...(await pic(s)), title, brand: x.brand, tag } });
    };
    if (p.kind === "single") {
      await perfumeSlides(p.single, p.single.price);
    } else {
      const items = p.set.items.filter((i) => i.name || i.photos.length);
      const [first, ...rest] = p.set.photos;
      const names = items.map((i) => i.name).filter(Boolean);
      out.push({ name: p.set.name, slide: { kind: "hero", key: "set-hero", ...(await pic(first)), title: p.set.name || "The Set", brand: names.length ? `The set · ${names.length} fragrance${names.length === 1 ? "" : "s"}` : "The set", price: p.set.price ? fmtPrice(p.set.price) : undefined, lines: names } });
      for (const s of rest) out.push({ name: p.set.name, slide: { kind: "hero", key: `set-${s.id}`, ...(await pic(s)), title: p.set.name || "The Set", brand: "The set" } });
      for (const [i, x] of items.entries()) await perfumeSlides(x, undefined, `${i + 1} of ${items.length} · ${p.set.name || "the set"}`, p.set.layout === "combined");
    }
    // the swipe hint goes on the first slide, when there's something to swipe to
    const sw = swipeRef.current;
    if (sw.on && sw.text.trim() && out.length > 1 && out[0].slide.kind === "hero") out[0].slide.swipe = sw.text.trim();
    return out;
  };

  const renderAll = useCallback(async () => {
    setRendering(true); setRenderError("");
    try {
      await prepare();
      const list = await build(postRef.current);
      const next: { key: string; url: string; blob: Blob; name: string; slide: Slide }[] = [];
      for (const [i, { slide, name }] of list.entries()) {
        const blob = await toBlob(renderSlide(slide));
        next.push({ slide, key: slide.key, blob, url: URL.createObjectURL(blob), name: `perf-${String(i + 1).padStart(2, "0")}-${slug(name)}.png` });
      }
      setSlides((old) => { old.forEach((s) => URL.revokeObjectURL(s.url)); return next; });
      setVideo((v) => { if (v) URL.revokeObjectURL(v.url); return null; });
    } catch (e: any) {
      setRenderError(e.message || "Couldn't draw the slides.");
    } finally { setRendering(false); }
  }, []);

  // live preview: redraw shortly after edits settle
  const allShots = [post.single.photos, post.set.photos, ...post.set.items.map((i) => i.photos)].flat();
  const busyPhotos = !shotsDone(allShots);
  useEffect(() => {
    if (busyPhotos) return;
    const t = setTimeout(renderAll, 450);
    return () => clearTimeout(t);
  }, [post.kind, post.single, post.set, busyPhotos, noteV, swipe, renderAll]);

  // ---------------------------------------------------------------- export
  const files = () => slides.map((s) => new File([s.blob], s.name, { type: "image/png" }));
  const canShareFiles = typeof navigator !== "undefined" && !!navigator.canShare && slides.length > 0 && navigator.canShare({ files: files().slice(0, 1) });
  const shareAll = async () => {
    try { await navigator.share({ files: files() }); } catch { /* cancelled */ }
  };
  const downloadAll = () => slides.forEach((s, i) => setTimeout(() => {
    const a = document.createElement("a"); a.href = s.url; a.download = s.name; a.click();
  }, i * 250));

  // ---------------------------------------------------------------- video
  const [videoFormat, setVideoFormat] = useState<VideoFormat>("reel");
  const [video, setVideo] = useState<{ url: string; file: File; duration: number } | null>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [videoError, setVideoError] = useState("");
  /** Seconds per slide, where the default was changed; keyed by slide key. */
  const [seconds, setSecondsState] = useState<Record<string, number>>({});
  const clearVideo = () => setVideo((v) => { if (v) URL.revokeObjectURL(v.url); return null; });
  const setSeconds = (key: string, v: number | undefined) => {
    setSecondsState((m) => { const n = { ...m }; if (v == null) delete n[key]; else n[key] = Math.round(v * 2) / 2; return n; });
    clearVideo();
  };
  const makeVideo = async () => {
    setVideoError(""); setVideoProgress(0);
    setVideo((v) => { if (v) URL.revokeObjectURL(v.url); return null; });
    try {
      const list = (await build(postRef.current)).map((x) => x.slide);
      const r = await encodeVideo(list, videoFormat, setVideoProgress, list.map((x) => seconds[x.key]));
      const p = postRef.current;
      const name = `perf-${videoFormat}-${slug(p.kind === "single" ? p.single.name : p.set.name)}.${r.ext}`;
      setVideo({ url: URL.createObjectURL(r.blob), file: new File([r.blob], name, { type: r.blob.type }), duration: r.duration });
    } catch (e: any) {
      setVideoError(e.message || "Couldn't make the video.");
    } finally { setVideoProgress(null); }
  };
  const saveVideo = async () => {
    if (!video) return;
    if (navigator.canShare?.({ files: [video.file] })) {
      try { await navigator.share({ files: [video.file] }); } catch { /* cancelled */ }
      return;
    }
    const a = document.createElement("a"); a.href = video.url; a.download = video.file.name; a.click();
  };
  const estLength = Math.round(timeline(slides.map((s) => s.slide), slides.map((s) => seconds[s.key])).duration * 10) / 10;

  // ---------------------------------------------------------------- caption
  const [caption, setCaption] = useState("");
  const [capBusy, setCapBusy] = useState(false);
  const [capError, setCapError] = useState("");
  const [copied, setCopied] = useState(false);
  const writeCaption = async () => {
    setCapBusy(true); setCapError("");
    const p = postRef.current;
    const item = (x: Perfume) => ({ name: x.name, brand: x.brand, stats: captionStats(x.stats) });
    const body = p.kind === "single"
      ? { kind: "single", ...item(p.single), price: p.single.price ? fmtPrice(p.single.price) : "", notes: p.direction }
      : { kind: "set", name: p.set.name, price: p.set.price ? fmtPrice(p.set.price) : "", items: p.set.items.filter((i) => i.name).map(item), notes: p.direction };
    try { setCaption((await api.caption(body)).caption); }
    catch (e: any) { setCapError(e.message); }
    finally { setCapBusy(false); }
  };
  const copy = async () => {
    await navigator.clipboard.writeText(caption);
    setCopied(true); setTimeout(() => setCopied(false), 1600);
  };

  const reset = () => {
    if (!confirm("Start a new post? This clears everything on screen.")) return;
    setPost(initial()); setCaption(""); setSlides([]); setSecondsState({});
  };

  const ready = post.kind === "single" ? !!post.single.name : !!post.set.name;

  return (
    <NoteLibCtx.Provider value={{ has: noteHas, v: noteV, refresh: refreshNotes }}>
    <div className="studio">
      <header className="bar">
        <img src="/logo.png" alt="perf." className="bar-logo" />
        <span className="bar-title">post studio</span>
        <button className="link" onClick={reset}>New</button>
        <button className="link" onClick={onOut} title={`Signed in as ${user}`}>Sign out</button>
      </header>

      <main className="col">
        <div className="seg" role="tablist" aria-label="Post type">
          {(["single", "set"] as const).map((k) => (
            <button key={k} role="tab" aria-selected={post.kind === k} className={post.kind === k ? "on" : ""} onClick={() => setPost((p) => ({ ...p, kind: k }))}>
              {k === "single" ? "Single perfume" : "Perfume set"}
            </button>
          ))}
        </div>

        {post.kind === "single" ? (
          <section className="card">
            <PerfumeFields p={post.single} withPrice onChange={setSingle} onFetch={(l) => fetchStats(post.single.key, l)} addFiles={addFiles} />
          </section>
        ) : (
          <>
            <section className="card">
              <h2>The set</h2>
              <label>Set name<input value={post.set.name} onChange={(e) => setSetInfo({ name: e.target.value })} placeholder="e.g. Sauvage Gift Set" /></label>
              <label><span>Price <span className="opt">optional</span></span><input value={post.set.price} onChange={(e) => setSetInfo({ price: e.target.value })} inputMode="decimal" placeholder="e.g. 850 or TT$850" /></label>
              <Photos label="Photo of the opened set" photos={post.set.photos} onChange={(photos) => setSetInfo({ photos })} addFiles={addFiles} />
              <div className="layout-pick">
                <span className="lbl">Slides for each fragrance</span>
                <div className="seg small-seg" role="radiogroup" aria-label="Slides for each fragrance">
                  {([["combined", "1 combined slide"], ["split", "Photo + stats (2)"]] as const).map(([k, l]) => (
                    <button key={k} role="radio" aria-checked={post.set.layout === k} className={post.set.layout === k ? "on" : ""} onClick={() => setSetInfo({ layout: k })}>{l}</button>
                  ))}
                </div>
              </div>
            </section>
            {post.set.items.map((it, i) => (
              <section className="card" key={it.key}>
                <div className="card-head">
                  <h2>Fragrance {i + 1}</h2>
                  {post.set.items.length > 1 && (
                    <button className="link danger" onClick={() => setSetInfo({ items: post.set.items.filter((x) => x.key !== it.key) })}>Remove</button>
                  )}
                </div>
                <PerfumeFields p={it} onChange={(patch) => setItem(it.key, patch)} onFetch={(l) => fetchStats(it.key, l)} addFiles={addFiles} />
              </section>
            ))}
            <button className="btn ghost wide" onClick={() => setSetInfo({ items: [...post.set.items, newPerfume()] })}>+ Add a fragrance to the set</button>
          </>
        )}

        <section className="card">
          <div className="card-head">
            <h2>Slides</h2>
            <span className="muted small">{rendering || busyPhotos ? "Updating…" : `${slides.length} × 1080²`}</span>
          </div>
          <label className="check">
            <input type="checkbox" checked={swipe.on} onChange={(e) => setSwipe({ on: e.target.checked })} />
            <span>"Swipe for more" arrow on the first slide</span>
          </label>
          {swipe.on && (
            <input value={swipe.text} onChange={(e) => setSwipe({ text: e.target.value })} maxLength={32} placeholder="Swipe for more" aria-label="Swipe hint text" />
          )}
          {!ready && <p className="muted small">Add a {post.kind === "single" ? "perfume" : "set"} name and photos to see the slides.</p>}
          {renderError && <p className="err">{renderError}</p>}
          {slides.length > 0 && (
            <>
              <div className="slides">
                {slides.map((s, i) => (
                  <figure key={s.key} className="slide">
                    <img src={s.url} alt={`Slide ${i + 1}`} />
                    <figcaption>{i + 1}<a href={s.url} download={s.name}>Save</a></figcaption>
                  </figure>
                ))}
              </div>
              <p className="muted small">Tip: on a phone, press and hold a slide to save it to Photos.</p>
            </>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Video</h2>
            {slides.length > 0 && <span className="muted small">{estLength}s total</span>}
          </div>
          <p className="muted small">The slides animated into one video, to post as a Reel or a video post. Add music in Instagram.</p>
          <div className="seg small-seg" role="radiogroup" aria-label="Video format">
            {(Object.keys(FORMATS) as VideoFormat[]).map((k) => (
              <button key={k} role="radio" aria-checked={videoFormat === k} className={videoFormat === k ? "on" : ""} onClick={() => { setVideoFormat(k); clearVideo(); }} disabled={videoProgress != null}>{FORMATS[k].label}</button>
            ))}
          </div>
          {slides.length > 0 && (
            <div className="timing">
              <div className="timing-head">
                <span className="lbl">Seconds per slide</span>
                {Object.keys(seconds).length > 0 && <button className="link" onClick={() => { setSecondsState({}); clearVideo(); }} disabled={videoProgress != null}>Reset</button>}
              </div>
              {slides.map((s, i) => {
                const v = seconds[s.key] ?? defaultSeconds(s.slide);
                const kind = s.slide.kind === "stats" ? "Stats" : s.slide.kind === "combo" ? "Photo + stats" : i === 0 ? "Cover" : "Photo";
                return (
                  <div key={s.key} className="timing-row">
                    <img src={s.url} alt="" />
                    <span className="timing-name"><b>{i + 1}. {kind}</b><span>{s.slide.title}</span></span>
                    <div className="stepper">
                      <button onClick={() => setSeconds(s.key, Math.max(MIN_SECONDS, v - 0.5))} disabled={v <= MIN_SECONDS || videoProgress != null} aria-label={`Shorter slide ${i + 1}`}>−</button>
                      <span className={seconds[s.key] != null ? "changed" : ""}>{v.toFixed(1)}s</span>
                      <button onClick={() => setSeconds(s.key, Math.min(MAX_SECONDS, v + 0.5))} disabled={v >= MAX_SECONDS || videoProgress != null} aria-label={`Longer slide ${i + 1}`}>+</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {videoProgress != null ? (
            <div className="progress" role="progressbar" aria-valuenow={Math.round(videoProgress * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${Math.round(videoProgress * 100)}%` }} /><span>Making video… {Math.round(videoProgress * 100)}%</span>
            </div>
          ) : (
            <button className="btn wide" onClick={makeVideo} disabled={!slides.length || rendering || busyPhotos}>{video ? "Make it again" : "Make video"}</button>
          )}
          {videoError && <p className="err">{videoError}</p>}
          {video && (
            <>
              <video className={`video-preview ${videoFormat}`} src={video.url} controls playsInline muted loop autoPlay />
              <button className="btn primary wide" onClick={saveVideo}>Share / save video</button>
            </>
          )}
        </section>

        <section className="card">
          <h2>Caption</h2>
          <label><span>Direction for Claude <span className="opt">optional</span></span>
            <input value={post.direction} onChange={(e) => setPost((p) => ({ ...p, direction: e.target.value }))} placeholder="e.g. Valentine's Day, limited stock" />
          </label>
          <button className="btn wide" onClick={writeCaption} disabled={capBusy || !ready}>{capBusy ? "Writing…" : caption ? "Write another" : "Write caption with Claude"}</button>
          {capError && <p className="err">{capError}</p>}
          {caption && (
            <>
              <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={12} />
              <button className="btn ghost wide" onClick={copy}>{copied ? "Copied ✓" : "Copy caption"}</button>
            </>
          )}
        </section>
        <div className="spacer" />
      </main>

      <footer className="dock">
        {canShareFiles ? (
          <button className="btn primary big" disabled={!slides.length || rendering || busyPhotos} onClick={shareAll}>Share / save {slides.length} slide{slides.length === 1 ? "" : "s"}</button>
        ) : (
          <button className="btn primary big" disabled={!slides.length || rendering || busyPhotos} onClick={downloadAll}>Download {slides.length} slide{slides.length === 1 ? "" : "s"}</button>
        )}
      </footer>
    </div>
    </NoteLibCtx.Provider>
  );
}

// ------------------------------------------------------------------ perfume fields
function PerfumeFields({ p, withPrice, onChange, onFetch, addFiles }: {
  p: Perfume; withPrice?: boolean;
  onChange: (patch: Partial<Perfume>) => void;
  onFetch: (link: string) => void;
  addFiles: (f: FileList | null) => Shot[];
}) {
  return (
    <>
      <label>Perfume name<input value={p.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="e.g. Sauvage Eau de Parfum" /></label>
      <label>Brand<input value={p.brand} onChange={(e) => onChange({ brand: e.target.value })} placeholder="Filled in from the link" /></label>
      <label>Fragrantica link
        <div className="row">
          <input value={p.link} onChange={(e) => onChange({ link: e.target.value })} onBlur={() => p.link && p.statsState === "idle" && onFetch(p.link)}
            inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="https://www.fragrantica.com/perfume/…" />
          <button className="btn" onClick={() => onFetch(p.link)} disabled={!p.link || p.statsState === "loading"}>{p.statsState === "loading" ? "…" : "Get stats"}</button>
        </div>
      </label>
      {withPrice && <label><span>Price <span className="opt">optional</span></span><input value={p.price} onChange={(e) => onChange({ price: e.target.value })} inputMode="decimal" placeholder="e.g. 450 or TT$450" /></label>}
      <Photos label="Product photos (first one is the main photo; cut-out PNGs look best)" photos={p.photos} onChange={(photos) => onChange({ photos })} addFiles={addFiles} fallbackId={fragranticaId(p)} />
      <StatsBox p={p} onChange={(stats) => onChange({ stats })} />
    </>
  );
}

// ------------------------------------------------------------------ photos
function Photos({ label, photos, onChange, addFiles, fallbackId }: {
  label: string; photos: Shot[]; onChange: (p: Shot[]) => void;
  addFiles: (f: FileList | null) => Shot[]; fallbackId?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const move = (i: number, d: number) => {
    const next = [...photos]; const [s] = next.splice(i, 1); next.splice(Math.max(0, Math.min(next.length, i + d)), 0, s); onChange(next);
  };
  return (
    <div className="photos">
      <span className="lbl">{label}</span>
      <div className="thumbs">
        {!photos.length && fallbackId && (
          <div className="thumb done fallback">
            <div className="thumb-img"><img src={`/api/fragrantica-photo/${fallbackId}`} alt="" /><span className="main-tag">Main</span></div>
            <div className="thumb-state">Fragrantica photo (used until you add one)</div>
          </div>
        )}
        {photos.map((s, i) => (
          <div key={s.id} className={`thumb ${s.status}`}>
            <div className="thumb-img"><img src={s.cut || s.preview} alt="" />{i === 0 && <span className="main-tag">Main</span>}</div>
            <div className="thumb-state">
              {s.status === "working" ? "Preparing…" : s.status === "error" ? <span className="err">{s.error}</span>
                : s.kind === "cutout" ? "Cut-out ✓" : s.kind === "white" ? "White background ✓" : "Shown on a card"}
            </div>
            <div className="thumb-actions">
              {i > 0 && <button onClick={() => move(i, -1)} aria-label="Move earlier">←</button>}
              {i < photos.length - 1 && <button onClick={() => move(i, 1)} aria-label="Move later">→</button>}
              <button className="danger" onClick={() => { URL.revokeObjectURL(s.preview); onChange(photos.filter((x) => x.id !== s.id)); }} aria-label="Remove photo">✕</button>
            </div>
          </div>
        ))}
        <button className="add-photo" onClick={() => input.current?.click()}>
          <span>+</span>Add photos
        </button>
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { const s = addFiles(e.target.files); onChange([...photos, ...s]); e.target.value = ""; }} />
    </div>
  );
}

// ------------------------------------------------------------------ stats
const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

function StatsBox({ p, onChange }: { p: Perfume; onChange: (s: Stats) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (p.statsState === "error") setOpen(true); }, [p.statsState]);
  const s = p.stats;
  if (!s) return <p className="muted small">Paste the Fragrantica link to pull in notes, accords and performance.</p>;
  const set = (patch: Partial<Stats>) => onChange({ ...s, ...patch });
  const notes = s.notes;
  return (
    <div className="stats">
      {p.statsState === "error" && <p className="warn">{p.statsError}</p>}
      {p.statsState === "ok" && (
        <p className="ok">
          ✓ {s.accords.slice(0, 3).map((a) => a[0]).join(", ") || "Stats loaded"}
          {s.longevity != null && <> · {longevityLabel(s.longevity).toLowerCase()}</>}
        </p>
      )}
      <button className="link" onClick={() => setOpen((o) => !o)}>{open ? "Hide stats" : "Check / edit stats"}</button>
      {open && (
        <div className="stats-edit">
          <label><span>Accords, strongest first <span className="opt">comma separated</span></span>
            <input value={s.accords.map((a) => a[0]).join(", ")}
              onChange={(e) => { const names = list(e.target.value); set({ accords: names.map((n, i) => [n, s.accords.find((a) => a[0] === n)?.[1] ?? Math.max(20, 100 - i * 14)]) }); }} />
          </label>
          {(["top", "heart", "base"] as const).map((k) => (
            <label key={k}>{k === "top" ? "Top notes" : k === "heart" ? "Heart notes" : "Base notes"}
              <input value={notes[k].join(", ")} onChange={(e) => set({ notes: { ...notes, [k]: list(e.target.value) } })} />
            </label>
          ))}
          <label><span>Longevity: <b>{longevityLabel(s.longevity) || "not set"}</b></span>
            <input type="range" min={1} max={5} step={0.25} value={s.longevity ?? 3} onChange={(e) => set({ longevity: Number(e.target.value) })} />
          </label>
          <label><span>Projection: <b>{sillageLabel(s.sillage) || "not set"}</b></span>
            <input type="range" min={1} max={4} step={0.25} value={s.sillage ?? 2.5} onChange={(e) => set({ sillage: Number(e.target.value) })} />
          </label>
          <SeasonToggles s={s} onChange={set} />
          <NotePhotos notes={[...notes.top, ...notes.heart, ...notes.base, ...(notes.all ?? [])]} />
        </div>
      )}
    </div>
  );
}

function SeasonToggles({ s, onChange }: { s: Stats; onChange: (p: Partial<Stats>) => void }) {
  const seasons = s.seasons ?? { spring: 0, summer: 0, autumn: 0, winter: 0 };
  const day = s.daypart ?? { day: 0, night: 0 };
  const smax = Math.max(...SEASONS.map(([k]) => seasons[k] || 0));
  const dmax = Math.max(day.day || 0, day.night || 0);
  const on = (v: number, max: number) => max > 0 && v >= max * 0.75;
  // toggling switches to simple on/off values
  const flipSeason = (k: keyof typeof seasons) => {
    const next = Object.fromEntries(SEASONS.map(([x]) => [x, on(seasons[x] || 0, smax) ? 1 : 0])) as typeof seasons;
    next[k] = next[k] ? 0 : 1;
    onChange({ seasons: next });
  };
  const flipDay = (k: "day" | "night") => {
    const next = { day: on(day.day || 0, dmax) ? 1 : 0, night: on(day.night || 0, dmax) ? 1 : 0 };
    next[k] = next[k] ? 0 : 1;
    onChange({ daypart: next });
  };
  return (
    <div className="toggles">
      <span className="lbl">Best worn</span>
      <div className="chips">
        {SEASONS.map(([k, l]) => <button key={k} className={on(seasons[k] || 0, smax) ? "on" : ""} onClick={() => flipSeason(k)}>{l}</button>)}
        <button className={on(day.day || 0, dmax) ? "on" : ""} onClick={() => flipDay("day")}>Day</button>
        <button className={on(day.night || 0, dmax) ? "on" : ""} onClick={() => flipDay("night")}>Night</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ note images
function NoteIcon({ note, photo }: { note: string; photo?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, 88, 88);
    if (!photo) { drawNoteIcon(ctx, note, 44, 44, 42); return; }
    let live = true;
    loadImage(photo).then((img) => { if (live) { ctx.clearRect(0, 0, 88, 88); drawNoteIcon(ctx, note, 44, 44, 42, img); } }).catch(() => drawNoteIcon(ctx, note, 44, 44, 42));
    return () => { live = false; };
  }, [note, photo]);
  return <canvas ref={ref} width={88} height={88} className="note-icon" aria-hidden />;
}

function NotePhotos({ notes }: { notes: string[] }) {
  const lib = useContext(NoteLibCtx);
  const input = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const unique = [...new Map(notes.map((n) => [noteSlug(n), n])).entries()].filter(([k]) => k);
  if (!unique.length) return null;

  const upload = async (file: File | undefined) => {
    if (!file || !target) return;
    setBusy(target); setError("");
    try { await api.putNote(target, file); lib.refresh(); }
    catch (e: any) { setError(e.message); }
    finally { setBusy(null); setTarget(null); }
  };
  const remove = async (slug: string) => {
    setBusy(slug);
    try { await api.deleteNote(slug); lib.refresh(); } finally { setBusy(null); }
  };

  return (
    <div className="note-photos">
      <span className="lbl">Note images <span className="opt">a photo replaces the perf. icon on every post</span></span>
      <ul>
        {unique.map(([slug, name]) => {
          const has = lib.has.has(slug);
          return (
            <li key={slug} className={busy === slug ? "busy" : ""}>
              <NoteIcon note={name} photo={has ? noteUrl(slug, lib.v) : undefined} />
              <span className="note-name">{name}</span>
              {busy === slug ? <span className="muted small">Saving…</span> : (
                <>
                  <button onClick={() => { setTarget(slug); input.current?.click(); }}>{has ? "Change" : "Add photo"}</button>
                  {has && <button className="danger" onClick={() => remove(slug)} aria-label={`Remove photo for ${name}`}>✕</button>}
                </>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p className="err">{error}</p>}
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}

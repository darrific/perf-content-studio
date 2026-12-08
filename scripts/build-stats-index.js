#!/usr/bin/env node
// Builds the fragrance stats index from the Kaggle "Fragrantica Perfumes" dataset
// (ledecanteur/fragrantica-perfumes, perfumes.jsonl).
//
//   npm run build-stats -- /path/to/perfumes.jsonl
//
// Default path: ../perf-web-v2/data/kaggle/perfumes.jsonl
// Writes data/stats/<shard>.json, keyed by the Fragrantica id (the number at the end of a
// fragrantica.com/perfume/... link). Only the facts the graphics need are kept: no descriptions,
// no photos, no reviews.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const src = path.resolve(process.argv[2] || path.join(root, "../perf-web-v2/data/kaggle/perfumes.jsonl"));
const out = path.join(root, "data", "stats");
const SHARDS = 512;

if (!fs.existsSync(src)) {
  console.error(`Dataset not found: ${src}\nDownload it with:\n  kaggle datasets download ledecanteur/fragrantica-perfumes -f perfumes.jsonl`);
  process.exit(1);
}

const avg = (x) => (x && typeof x.average === "number" ? Math.round(x.average * 100) / 100 : null);
const votes = (x) => (x?.histogram ?? []).reduce((n, b) => n + (b.count || 0), 0);
const names = (list) => (list ?? []).map((n) => n.name).filter(Boolean);

function compact(r) {
  const t = r.notes?.tiered ?? {};
  const flat = r.notes?.flat ?? r.notes?.untiered ?? [];
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    year: r.year ?? null,
    gender: r.gender ?? null,
    perfumers: (r.perfumers ?? []).map((p) => p.name),
    accords: (r.accords ?? []).map((a) => [a.name, a.strength]),
    notes: {
      top: names(t.top),
      heart: names(t.middle ?? t.heart),
      base: names(t.base),
      ...(t.top || t.middle || t.base ? {} : { all: names(flat) }),
    },
    rating: avg(r.rating),
    ratingVotes: votes(r.rating),
    longevity: avg(r.longevity),
    sillage: avg(r.sillage),
    seasons: r.seasons ?? null,
    daypart: r.daypart ?? null,
    lean: r.community_gender ?? null,
  };
}

const shards = Array.from({ length: SHARDS }, () => ({}));
let n = 0;
const rl = readline.createInterface({ input: fs.createReadStream(src), crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  try {
    const r = JSON.parse(line);
    if (typeof r.id !== "number") continue;
    shards[r.id % SHARDS][r.id] = compact(r);
    if (++n % 20000 === 0) console.log(`  ${n.toLocaleString()} perfumes…`);
  } catch { /* skip bad line */ }
}
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
shards.forEach((s, i) => fs.writeFileSync(path.join(out, `${i}.json`), JSON.stringify(s)));
fs.writeFileSync(path.join(out, "meta.json"), JSON.stringify({ shards: SHARDS, count: n, builtAt: new Date().toISOString() }));
console.log(`Done: ${n.toLocaleString()} perfumes → ${path.relative(root, out)}/`);

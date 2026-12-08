// Fragrance stats by Fragrantica link.
//
// Fragrantica blocks automated requests (Cloudflare), so stats come from a local index built from the
// Kaggle Fragrantica dataset (npm run build-stats). The id at the end of a fragrantica.com/perfume/... link
// is the key. Only facts are used (accords, notes, votes); the app draws them in perf.'s own design.
import fs from "node:fs";
import path from "node:path";

const LINK_RE = /fragrantica\.[a-z.]+\/perfume\/([^/?#]+)\/([^/?#]+?)-(\d+)\.html/i;

export function parseLink(link) {
  const s = String(link || "").trim();
  if (/^\d{1,7}$/.test(s)) return { id: Number(s) };
  const m = s.match(LINK_RE);
  return m ? { id: Number(m[3]), designer: decodeURIComponent(m[1]).replace(/-/g, " "), name: decodeURIComponent(m[2]).replace(/-/g, " ") } : null;
}

export function createStats(root) {
  const dir = path.join(root, "data", "stats");
  let meta = null;
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8")); } catch {
    console.warn("[stats] No stats index yet. Build it with: npm run build-stats -- /path/to/perfumes.jsonl");
  }
  const cache = new Map(); // shard → object (small LRU)

  function shard(i) {
    if (cache.has(i)) { const v = cache.get(i); cache.delete(i); cache.set(i, v); return v; }
    let v = {};
    try { v = JSON.parse(fs.readFileSync(path.join(dir, `${i}.json`), "utf8")); } catch { /* missing shard */ }
    cache.set(i, v);
    if (cache.size > 40) cache.delete(cache.keys().next().value);
    return v;
  }

  return function lookup(req, res) {
    const parsed = parseLink(req.query.link);
    if (!parsed) return res.status(400).json({ error: "That doesn't look like a Fragrantica perfume link (…/perfume/Brand/Name-12345.html)." });
    if (!meta) return res.status(503).json({ error: "The stats index hasn't been built on this server yet." });
    const rec = shard(parsed.id % meta.shards)[parsed.id];
    if (!rec) {
      return res.status(404).json({
        error: "This perfume isn't in the stats index yet (it may be newer than the dataset). Fill in the stats by hand.",
        guess: parsed.name ? { name: parsed.name, brand: parsed.designer } : null,
      });
    }
    res.json(rec);
  };
}

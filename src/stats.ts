import type { Stats } from "./types";

// Our own words for the community scales (longevity is voted 1–5, projection 1–4).
export function longevityLabel(v: number | null | undefined) {
  if (v == null) return "";
  return v < 1.75 ? "Brief" : v < 2.5 ? "Light" : v < 3.25 ? "Moderate" : v < 4 ? "Long lasting" : "All day+";
}
export function sillageLabel(v: number | null | undefined) {
  if (v == null) return "";
  return v < 1.6 ? "Skin close" : v < 2.3 ? "Moderate" : v < 3.1 ? "Strong" : "Room filling";
}

export const SEASONS = [["spring", "Spring"], ["summer", "Summer"], ["autumn", "Fall"], ["winter", "Winter"]] as const;

/** Seasons that get at least 75% of the top season's votes. */
export function bestSeasons(s: Stats["seasons"]) {
  if (!s) return [] as string[];
  const max = Math.max(...SEASONS.map(([k]) => s[k] || 0));
  return max > 0 ? SEASONS.filter(([k]) => (s[k] || 0) >= max * 0.75).map(([, l]) => l) : [];
}
export function bestDaypart(d: Stats["daypart"]) {
  if (!d) return { day: false, night: false, label: "" };
  const max = Math.max(d.day || 0, d.night || 0);
  if (!max) return { day: false, night: false, label: "" };
  const day = (d.day || 0) >= max * 0.75, night = (d.night || 0) >= max * 0.75;
  return { day, night, label: day && night ? "day or night" : day ? "daytime" : "evenings" };
}
export function genderLabel(g: string | null | undefined) {
  return g === "male" ? "For him" : g === "female" ? "For her" : g === "unisex" ? "Unisex" : "";
}

export const emptyStats = (): Stats => ({
  accords: [], notes: { top: [], heart: [], base: [] }, longevity: null, sillage: null,
  seasons: { spring: 0, summer: 0, autumn: 0, winter: 0 }, daypart: { day: 0, night: 0 },
});

export const hasStats = (s: Stats | null): s is Stats =>
  !!s && (s.accords.length > 0 || s.notes.top.length + s.notes.heart.length + s.notes.base.length + (s.notes.all?.length ?? 0) > 0);

/** What the caption writer gets: words, not raw votes. */
export function captionStats(s: Stats | null) {
  if (!s) return null;
  const notes = s.notes.top.length || s.notes.heart.length || s.notes.base.length
    ? { top: s.notes.top, heart: s.notes.heart, base: s.notes.base } : { key: s.notes.all ?? [] };
  return {
    accords: s.accords, notes, longevityLabel: longevityLabel(s.longevity), sillageLabel: sillageLabel(s.sillage),
    bestSeasons: bestSeasons(s.seasons), daypart: bestDaypart(s.daypart).label, gender: genderLabel(s.gender),
  };
}

export interface Shot {
  id: string;
  file: File;
  preview: string;          // object URL of the original
  cut?: string;             // object URL of the prepared photo (rotated, resized, trimmed)
  status: "working" | "done" | "error";
  transparent?: boolean;    // a cut-out with a transparent background
  error?: string;
}

/** Fragrance facts (from the stats index or typed in by hand). */
export interface Stats {
  name?: string;
  brand?: string;
  year?: number | null;
  gender?: string | null;
  perfumers?: string[];
  accords: [string, number][];
  notes: { top: string[]; heart: string[]; base: string[]; all?: string[] };
  rating?: number | null;
  ratingVotes?: number;
  longevity: number | null; // 1–5
  sillage: number | null;   // 1–4
  seasons: { spring: number; summer: number; autumn: number; winter: number } | null;
  daypart: { day: number; night: number } | null;
}

export interface Perfume {
  key: string;
  name: string;
  brand: string;
  link: string;
  price: string;
  photos: Shot[];
  stats: Stats | null;
  statsState: "idle" | "loading" | "ok" | "error";
  statsError?: string;
}

export interface SetInfo {
  name: string;
  price: string;
  photos: Shot[];
  items: Perfume[];
}

export type Slide =
  | { kind: "hero"; key: string; image?: HTMLImageElement; opaque?: boolean; title: string; brand: string; price?: string; lines?: string[]; tag?: string }
  | { kind: "stats"; key: string; title: string; brand: string; stats: Stats; noteImages?: Record<string, HTMLImageElement> };

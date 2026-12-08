import type { CutMode, Stats } from "./types";

export class ApiError extends Error {
  constructor(message: string, public status: number, public body: any) { super(message); }
}

let onSignedOut: () => void = () => {};
export const setSignedOutHandler = (f: () => void) => { onSignedOut = f; };

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`/api${path}`, {
    credentials: "same-origin",
    ...init,
    headers: { "X-Perf": "1", ...(init.headers || {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (res.status === 401 && !path.startsWith("/auth/")) onSignedOut();
    throw new ApiError(body.error || `Request failed (${res.status})`, res.status, body);
  }
  return res;
}

const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const api = {
  me: async () => (await (await call("/auth/me")).json()) as { user: string | null },
  login: async (username: string, password: string) => (await (await call("/auth/login", json({ username, password }))).json()) as { user: string },
  logout: async () => { await call("/auth/logout", { method: "POST" }); },
  stats: async (link: string) => (await (await call(`/stats?link=${encodeURIComponent(link)}`)).json()) as Stats,
  cutout: async (file: Blob, mode: CutMode) => {
    const res = await call(`/cutout?mode=${mode}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
    return { blob: await res.blob(), how: (res.headers.get("X-Cutout") || "kept") as "existing" | "removed" | "kept" };
  },
  notes: async () => (await (await call("/notes")).json()) as { notes: string[] },
  putNote: async (slug: string, file: Blob, mode: CutMode = "auto") => {
    await call(`/notes/${slug}?mode=${mode}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
  },
  deleteNote: async (slug: string) => { await call(`/notes/${slug}`, { method: "DELETE" }); },
  caption: async (post: unknown) => (await (await call("/caption", json(post))).json()) as { caption: string },
};

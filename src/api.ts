import type { PhotoKind, Stats } from "./types";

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
  photo: async (file: Blob) => {
    const res = await call("/photo", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
    return { blob: await res.blob(), kind: (res.headers.get("X-Photo") || "photo") as PhotoKind };
  },
  /** Fragrantica's bottle photo, for perfumes nobody has uploaded a photo of. */
  fragranticaPhoto: async (id: number) => {
    const res = await call(`/fragrantica-photo/${id}`);
    return { blob: await res.blob(), kind: (res.headers.get("X-Photo") || "photo") as PhotoKind };
  },
  notes: async () => (await (await call("/notes")).json()) as { notes: string[] },
  putNote: async (slug: string, file: Blob) => {
    await call(`/notes/${slug}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
  },
  deleteNote: async (slug: string) => { await call(`/notes/${slug}`, { method: "DELETE" }); },
  caption: async (post: unknown) => (await (await call("/caption", json(post))).json()) as { caption: string },
};

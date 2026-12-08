// Sign-in for authorized users only.
//
// Accounts live in data/users.json (scrypt password hashes), managed with:
//   npm run add-user -- <name>      npm run remove-user -- <name>      npm run list-users
//
// Sessions are HMAC-signed, HttpOnly, SameSite=Strict cookies (7 days). Every API call that changes
// something must also send the X-Perf header, which a cross-site form can't add. An address is locked
// out for 15 minutes after 8 wrong passwords.
//
//   SESSION_SECRET  any long random string (openssl rand -hex 32); keeps people signed in across restarts
//   USERS_FILE      where accounts are kept (default data/users.json)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const COOKIE = "perf_studio";
const SESSION_DAYS = 7;
const MAX_FAILS = 8;
const LOCK_MINUTES = 15;
const SCRYPT = { N: 16384, r: 8, p: 1 };

export const usersFile = (root, env = process.env) => path.resolve(env.USERS_FILE || path.join(root, "data", "users.json"));

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 32, SCRYPT);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

// A hash to check against when the username doesn't exist, so timing doesn't reveal valid usernames.
const DUMMY = hashPassword(crypto.randomBytes(16).toString("hex"));

function checkPassword(password, hash) {
  if (typeof password !== "string" || !password || password.length > 512) return false;
  const [kind, salt, key] = String(hash).split("$");
  if (kind !== "scrypt" || !salt || !key) return false;
  const want = Buffer.from(key, "base64url");
  const got = crypto.scryptSync(password, Buffer.from(salt, "base64url"), want.length, SCRYPT);
  return crypto.timingSafeEqual(got, want);
}

export function readUsers(file) {
  try {
    const d = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(d.users) ? d.users : [];
  } catch { return []; }
}

export function writeUsers(file, users) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ users }, null, 2) + "\n", { mode: 0o600 });
}

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function createAuth(root, env = process.env) {
  const file = usersFile(root, env);
  let secret = env.SESSION_SECRET;
  if (!secret) {
    secret = crypto.randomBytes(32).toString("hex");
    console.warn("[auth] SESSION_SECRET is not set: everyone is signed out whenever the server restarts.");
  }
  if (!readUsers(file).length) console.warn(`[auth] No users yet. Add one with: npm run add-user -- <name>`);

  const sign = (data) => crypto.createHmac("sha256", secret).update(data).digest("base64url");
  const fails = new Map(); // ip → { n, until }

  function readSession(req) {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    if (!token) return null;
    const [data, sig] = token.split(".");
    if (!data || !sig || !safeEqual(sig, sign(data))) return null;
    try {
      const s = JSON.parse(Buffer.from(data, "base64url").toString());
      if (!(s.exp > Date.now())) return null;
      // removing a user (or changing their password) ends their sessions
      const u = readUsers(file).find((x) => x.name === s.u);
      return u && s.v === sign(u.hash).slice(0, 12) ? s : null;
    } catch { return null; }
  }

  const cookie = (req, value, maxAge) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${req.secure ? "; Secure" : ""}`;

  return {
    login(req, res) {
      const users = readUsers(file);
      if (!users.length) return res.status(503).json({ error: "No accounts are set up yet. Run: npm run add-user -- <name>" });
      const ip = req.ip || req.socket.remoteAddress || "?";
      const f = fails.get(ip);
      if (f && f.until > Date.now()) {
        const mins = Math.ceil((f.until - Date.now()) / 60000);
        return res.status(429).json({ error: `Too many attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.` });
      }
      const { username, password } = req.body ?? {};
      const name = typeof username === "string" ? username.trim().toLowerCase() : "";
      const user = users.find((u) => u.name === name);
      const ok = checkPassword(password, user ? user.hash : DUMMY) && Boolean(user);
      if (!ok) {
        const n = (f && f.until && f.until <= Date.now() ? 0 : f?.n ?? 0) + 1;
        fails.set(ip, { n, until: n >= MAX_FAILS ? Date.now() + LOCK_MINUTES * 60000 : 0 });
        return res.status(401).json({ error: "Wrong username or password." });
      }
      fails.delete(ip);
      const data = Buffer.from(JSON.stringify({ u: user.name, v: sign(user.hash).slice(0, 12), exp: Date.now() + SESSION_DAYS * 864e5 })).toString("base64url");
      res.setHeader("Set-Cookie", cookie(req, `${data}.${sign(data)}`, SESSION_DAYS * 86400));
      res.json({ user: user.name });
    },

    logout(req, res) {
      res.setHeader("Set-Cookie", cookie(req, "", 0));
      res.json({ ok: true });
    },

    me(req, res) {
      const s = readSession(req);
      res.json({ user: s ? s.u : null });
    },

    require(req, res, next) {
      const s = readSession(req);
      if (!s) return res.status(401).json({ error: "Please sign in again." });
      if (req.method !== "GET" && req.headers["x-perf"] !== "1") return res.status(403).json({ error: "Missing request header." });
      req.user = s.u;
      next();
    },
  };
}

import { useState } from "react";
import { api } from "./api";

export default function Login({ onIn }: { onIn: (u: string) => void }) {
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try { onIn((await api.login(username, password)).user); }
    catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <main className="login">
      <div className="login-arch">
        <img src="/logo.png" alt="perf." className="login-logo" />
        <p className="login-sub">post studio</p>
      </div>
      <form onSubmit={submit} className="login-form">
        <label>Username<input value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" required /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete="current-password" required /></label>
        {error && <p className="err" role="alert">{error}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}

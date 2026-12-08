import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import "./styles.css";
import { api, setSignedOutHandler } from "./api";
import Login from "./Login";
import Studio from "./Studio";

function App() {
  const [user, setUser] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setSignedOutHandler(() => setUser(null));
    api.me().then((r) => setUser(r.user)).catch(() => setUser(null));
  }, []);
  if (user === undefined) return <div className="boot"><img src="/logo.png" alt="perf." /></div>;
  if (!user) return <Login onIn={setUser} />;
  return <Studio user={user} onOut={() => api.logout().finally(() => setUser(null))} />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);

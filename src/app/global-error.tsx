"use client";
import { useEffect, useState } from "react";

const KEY = "ryze_auto_reload";
/** Only while the page is still opening: later on, an error may come from a save, and the person has to see that it failed. */
const OPENING_MS = 30_000;

/** True once per screen every 2 minutes, when the screen failed while opening. */
function canAutoReload() {
  try {
    if (performance.now() > OPENING_MS) return false;
    const [path, at] = (sessionStorage.getItem(KEY) ?? "").split("|");
    if (path === location.pathname && Date.now() - Number(at) < 120_000) return false;
    sessionStorage.setItem(KEY, `${location.pathname}|${Date.now()}`);
    return true;
  } catch { return false; }
}

/** Customer links hold a private token, so a photo of this page only shows which kind of screen it was. */
const screenName = (path: string) => path.replace(/^\/(q|c|co|i|p|a|pay|po)\/[^/]+/, "/$1/…");

/**
 * Last-resort safety net (2026-12-03): if even the app frame crashes, show a message and a reload button, never a blank page.
 * A screen that fails while opening reloads itself once first, and the message says which screen and when (David 2026-12-30),
 * so a photo of it is enough to find the cause under Bug reports.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [retrying, setRetrying] = useState(false);
  const [where, setWhere] = useState("");
  useEffect(() => {
    setWhere(`${screenName(location.pathname)} · ${new Date().toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`);
    if (!canAutoReload()) return;
    setRetrying(true);
    const t = setTimeout(() => location.reload(), 1500);
    return () => clearTimeout(t);
  }, []);
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, sans-serif", background: "#f8fafc", color: "#1e293b" }}>
        <div style={{ maxWidth: 420, margin: "15vh auto", padding: 20, border: "1px solid #fde68a", background: "#fffbeb", borderRadius: 12 }}>
          <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>RyzeOS didn&apos;t load</h1>
          <p style={{ fontSize: 14, margin: "0 0 16px" }}>{retrying ? "Trying again…" : "Something went wrong on our side. Your saved work is safe."}</p>
          <button onClick={() => reset()} style={{ minHeight: 44, padding: "0 16px", borderRadius: 8, border: 0, background: "#6d28d9", color: "#fff", fontWeight: 600, marginRight: 8 }}>Try again</button>
          <button onClick={() => window.location.reload()} style={{ minHeight: 44, padding: "0 16px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontWeight: 600 }}>Reload</button>
          <p style={{ fontSize: 12, color: "#64748b", marginTop: 16 }}>{error.digest && <>Error code: {error.digest}<br /></>}{where}</p>
        </div>
      </body>
    </html>
  );
}

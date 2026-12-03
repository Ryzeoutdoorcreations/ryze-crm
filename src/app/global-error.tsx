"use client";

/** Last-resort safety net (2026-12-03): if even the app frame crashes, show a message and a reload button, never a blank page. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, sans-serif", background: "#f8fafc", color: "#1e293b" }}>
        <div style={{ maxWidth: 420, margin: "15vh auto", padding: 20, border: "1px solid #fde68a", background: "#fffbeb", borderRadius: 12 }}>
          <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>RyzeOS didn&apos;t load</h1>
          <p style={{ fontSize: 14, margin: "0 0 16px" }}>Something went wrong on our side. Your saved work is safe.</p>
          <button onClick={() => reset()} style={{ minHeight: 44, padding: "0 16px", borderRadius: 8, border: 0, background: "#6d28d9", color: "#fff", fontWeight: 600, marginRight: 8 }}>Try again</button>
          <button onClick={() => window.location.reload()} style={{ minHeight: 44, padding: "0 16px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontWeight: 600 }}>Reload</button>
          {error.digest && <p style={{ fontSize: 12, color: "#64748b", marginTop: 16 }}>Error code: {error.digest}</p>}
        </div>
      </body>
    </html>
  );
}

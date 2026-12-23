"use client";
import { useEffect, useState } from "react";

/** "in 40 min", kept right while the home page stays open. */
export function NextIn({ at, end }: { at: string; end: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const t = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, []);
  const min = Math.ceil((new Date(at).getTime() - now) / 60_000);
  const words = min > 0 ? `Next up in ${min < 60 ? `${min} min` : `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ""}`}` : now < new Date(end).getTime() ? "Happening now" : "Just ended";
  return <span suppressHydrationWarning>{words}</span>;
}

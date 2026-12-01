"use client";
import { useEffect, useRef } from "react";

/** Makes the Day board reach down to just above the bottom tab bar, so its columns scroll inside the screen. */
export function FitHeight({ min = 380, className, children }: { min?: number; className?: string; children: React.ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fit = () => {
      const box = el.current;
      if (!box) return;
      const main = box.closest("main");
      const bottom = main ? parseFloat(getComputedStyle(main).paddingBottom) - 16 : 0; // the tab bar sits in main's bottom padding
      const top = box.getBoundingClientRect().top + window.scrollY;
      box.style.height = `${Math.max(min, window.innerHeight - top - bottom)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [min]);
  return <div ref={el} className={className} style={{ height: "calc(100dvh - 26rem)", minHeight: min }}>{children}</div>;
}

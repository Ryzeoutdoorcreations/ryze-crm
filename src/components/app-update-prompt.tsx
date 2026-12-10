"use client";
/**
 * "Update RyzeOS" popup on the home screen, only inside the iPhone/iPad app (never in a browser). It compares the
 * app's own version with the newest one on the App Store (src/lib/app-store.ts), so it shows only once Apple has
 * actually released the update. Every app build since 1.0 has the App plugin, so existing installs get this too.
 * "Later" hides it until the app is next opened; versions older than Settings > Users > "Oldest app version allowed"
 * get no Later button.
 */
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { inApp } from "@/lib/native-app";
import { compareVersions } from "@/lib/version-compare";

type Info = { latest: string | null; min: string | null; url: string };
type Prompt = { have: string; latest: string; url: string; required: boolean };
const laterKey = (v: string) => `ryze.updateLater:${v}`;

export function AppUpdatePrompt() {
  const [prompt, setPrompt] = useState<Prompt | null>(null);

  const check = useCallback(async () => {
    if (!inApp()) return;
    try {
      const { App } = await import("@capacitor/app");
      const have = (await App.getInfo()).version;
      const r = await fetch("/api/app-version", { cache: "no-store" });
      if (!r.ok) return;
      const info = (await r.json()) as Info;
      const required = !!info.min && compareVersions(have, info.min) < 0;
      const newer = !!info.latest && compareVersions(have, info.latest) < 0;
      if (!newer && !required) return setPrompt(null);
      const latest = info.latest && newer ? info.latest : info.min!;
      if (!required) { try { if (sessionStorage.getItem(laterKey(latest))) return; } catch { /* private mode */ } }
      setPrompt({ have, latest, url: info.url, required });
    } catch { /* offline or an old app: say nothing */ }
  }, []);

  useEffect(() => {
    if (!inApp()) return;
    void check();
    // Coming back to the app (not just a fresh open) checks again too.
    let handle: { remove: () => Promise<void> } | undefined, gone = false;
    void import("@capacitor/app").then(({ App }) => App.addListener("appStateChange", (s) => { if (s.isActive) void check(); }))
      .then((h) => { if (gone) void h.remove(); else handle = h; }).catch(() => {});
    return () => { gone = true; void handle?.remove(); };
  }, [check]);

  if (!prompt) return null;
  const later = () => { try { sessionStorage.setItem(laterKey(prompt.latest), "1"); } catch { /* private mode */ } setPrompt(null); };

  // On document.body so it sits above everything else on the home screen, the training welcome popup included.
  return createPortal(
    <div className="fixed inset-0 z-[1500] flex items-end justify-center bg-slate-900/55 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center"
      role="dialog" aria-modal="true" aria-labelledby="app-update-title">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-192.png" alt="" className="mx-auto h-16 w-16 rounded-2xl shadow" />
        <h2 id="app-update-title" className="mt-4 text-xl font-bold text-slate-900">
          {prompt.required ? "Please update RyzeOS" : "A new RyzeOS update is ready"}
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          {prompt.required
            ? `This version (${prompt.have}) is out of date. Update from the App Store to keep using RyzeOS.`
            : `Version ${prompt.latest} is on the App Store. You have ${prompt.have}. Update to get the newest features and fixes.`}
        </p>
        {/* Not an allowed ryzeos.net page, so the app hands this link to iPhone, which opens the App Store. */}
        <a href={prompt.url} target="_blank" rel="noopener noreferrer"
          className="mt-5 block w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white">Update now</a>
        {!prompt.required && (
          <button type="button" onClick={later} className="mt-2 block w-full rounded-xl px-4 py-3 text-base font-medium text-slate-600">Later</button>
        )}
      </div>
    </div>,
    document.body,
  );
}

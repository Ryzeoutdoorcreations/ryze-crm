"use client";
import { useState } from "react";

/** Settings > AI assistant: plays a sample with the saved Google voice, or shows exactly why it failed. */
export function VoiceTest() {
  const [state, setState] = useState<{ busy?: boolean; ok?: string; err?: string }>({});
  const test = async () => {
    // Make the audio element on the tap itself so iPhones allow it to play after the wait.
    const el = new Audio();
    el.setAttribute("playsinline", "");
    try { (navigator as unknown as { audioSession?: { type: string } }).audioSession!.type = "playback"; } catch {}
    setState({ busy: true });
    try {
      const r = await fetch("/api/ai/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "Hi! This is Ryze AI. You have three appointments today, and the first one is at nine." }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error || `Error ${r.status}`);
      el.src = URL.createObjectURL(await r.blob());
      await el.play();
      setState({ ok: "Playing the Google voice. If you hear it here, the voice is working." });
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      setState({ err: /NotAllowed/i.test(why) ? "The clip was made, but the phone blocked playback. Tap Test voice again." : why });
    }
  };
  return (
    <div className="space-y-1">
      <button type="button" onClick={test} disabled={state.busy} className="rounded-md border border-violet-300 px-3 py-1.5 text-sm font-medium text-violet-700 disabled:opacity-50">
        {state.busy ? "Testing…" : "🔊 Test voice"}</button>
      {state.ok && <p className="text-xs text-green-700">{state.ok}</p>}
      {state.err && <p className="text-xs text-red-700">Voice test failed: {state.err}</p>}
      <p className="text-xs text-slate-500">Tests the saved voice and style. Save first if you changed them.</p>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { appPushTurnedOff, clearAppPushOff, inApp, registerAppPush, unregisterAppPush } from "@/lib/native-app";

type State = "loading" | "unsupported" | "install" | "off" | "on" | "blocked";

const b64 = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

async function subscribe() {
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const { key } = await (await fetch("/api/push", { cache: "no-store" })).json();
  let sub = await reg.pushManager.getSubscription();
  // Keys changed (e.g. set in Netlify later): start over with the new ones.
  if (sub && sub.options.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== key) {
    await sub.unsubscribe(); sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
  const r = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
  if (!r.ok) throw new Error("Couldn't save this device.");
}

/** Called when Messages opens: if notifications were allowed on this device, make sure the server still has it. */
export async function refreshPush() {
  if (inApp()) { if (!appPushTurnedOff()) await registerAppPush(false).catch(() => {}); return; }
  try { if (supported() && Notification.permission === "granted") await subscribe(); } catch { /* try again next time */ }
}

/** "Turn on notifications" for this phone, iPad or computer, with Home Screen steps for iPhone and iPad. */
export function PushToggle() {
  const [state, setState] = useState<State>("loading");
  const [err, setErr] = useState("");
  const [test, setTest] = useState<{ ok: boolean; message: string } | "sending" | null>(null);
  useEffect(() => {
    (async () => {
      if (inApp()) {
        const { PushNotifications } = await import("@capacitor/push-notifications");
        const { receive } = await PushNotifications.checkPermissions();
        return setState(receive === "denied" ? "blocked" : receive === "granted" && !appPushTurnedOff() ? "on" : "off");
      }
      if (isIOS() && !standalone()) return setState("install");
      if (!supported()) return setState("unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      const sub = Notification.permission === "granted" ? await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription() : null;
      setState(sub ? "on" : "off");
    })().catch(() => setState("off"));
  }, []);

  const turnOn = async () => {
    setErr("");
    try {
      if (inApp()) { clearAppPushOff(); const r = await registerAppPush(true); return setState(r === "granted" ? "on" : r === "denied" ? "blocked" : "off"); }
      const p = await Notification.requestPermission();
      if (p !== "granted") return setState(p === "denied" ? "blocked" : "off");
      await subscribe();
      setState("on");
    } catch (e) { setErr((e as Error).message || "Couldn't turn on notifications."); }
  };
  const turnOff = async () => {
    if (inApp()) { await unregisterAppPush(); return setState("off"); }
    const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
    if (sub) { await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
    setState("off");
  };

  // Saves this device again first (in case its address changed), then asks the server to send one notification here.
  const sendTest = async () => {
    setTest("sending");
    try {
      await refreshPush();
      const r = await fetch("/api/push/test", { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      setTest({ ok: !!j.ok, message: j.message ?? j.error ?? "Couldn't send a test." });
    } catch { setTest({ ok: false, message: "Couldn't reach RyzeOS. Check your signal and try again." }); }
  };

  if (state === "loading") return null;
  const log = state === "on" ? <AlertLog key={test && test !== "sending" ? test.message : "log"} /> : null;
  const card = "rounded-2xl border border-slate-200 bg-white p-4 text-left text-sm";
  if (state === "install") return (
    <div className={card}>
      <div className="font-medium text-slate-900">🔔 Get message alerts on this {/iPhone|iPod/.test(navigator.userAgent) ? "iPhone" : "iPad"}</div>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-slate-600">
        <li>Tap the <b>Share</b> button <span aria-hidden>(⬆️)</span> in Safari.</li>
        <li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        <li>Open <b>RyzeOS</b> from your Home Screen, come back to Messages, and tap <b>Turn on notifications</b>.</li>
      </ol>
      <p className="mt-2 text-xs text-slate-400">Apple only allows notifications from apps on the Home Screen.</p>
    </div>
  );
  if (state === "unsupported") return <p className="text-xs text-slate-400">This browser can&apos;t show notifications.</p>;
  if (state === "blocked") return (
    <div className={card}><div className="font-medium text-slate-900">🔕 Notifications are blocked</div>
      <p className="mt-1 text-slate-600">Turn them on for RyzeOS in this device&apos;s Settings (Notifications), then come back here.</p></div>
  );
  return (
    <div className="space-y-2">
    <div className={`${card} flex items-center gap-3`}>
      <span className="text-2xl" aria-hidden>{state === "on" ? "🔔" : "🔕"}</span>
      <div className="flex-1">
        <div className="font-medium text-slate-900">{state === "on" ? "Notifications are on" : "Get notified about new messages"}</div>
        <div className="text-xs text-slate-500">{state === "on" ? "For this device. Mute a busy conversation from its ⓘ button." : "On this device, even when RyzeOS is closed."}</div>
        {err && <div className="mt-1 text-xs text-red-600">{err}</div>}
        {state === "on" && (test === null || test === "sending"
          ? <button type="button" onClick={sendTest} disabled={test === "sending"} className="mt-1 text-xs font-medium text-violet-700 underline disabled:opacity-50" data-testid="push-test">{test === "sending" ? "Sending…" : "Send me a test"}</button>
          : <div className={`mt-1 text-xs ${test.ok ? "text-green-700" : "text-red-600"}`} data-testid="push-test-result">{test.message}</div>)}
      </div>
      {state === "on"
        ? <button type="button" onClick={turnOff} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs text-slate-600">Turn off</button>
        : <button type="button" onClick={turnOn} className="rounded-full bg-violet-700 px-4 py-1.5 text-white">Turn on notifications</button>}
    </div>
    {log}
    </div>
  );
}

type LogRow = { id: string; title: string; result: string; ok: boolean; createdAt: string };

/** "Your last alerts": each DM, @mention or alert meant for you, and whether it reached your devices or why not. */
function AlertLog() {
  const [rows, setRows] = useState<LogRow[] | null>(null);
  useEffect(() => { fetch("/api/push/log", { cache: "no-store" }).then((r) => r.json()).then((j) => setRows(j.rows ?? [])).catch(() => setRows([])); }, []);
  if (!rows?.length) return null;
  const when = (d: string) => new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-4 text-left text-sm" data-testid="alert-log">
      <summary className="cursor-pointer font-medium text-slate-900">Your last alerts</summary>
      <ul className="mt-2 divide-y divide-slate-100">{rows.map((r) => (
        <li key={r.id} className="py-2">
          <div className="flex gap-2"><span aria-hidden>{r.ok ? "✅" : "⚠️"}</span><span className="flex-1 font-medium text-slate-800">{r.title}</span><span className="shrink-0 text-xs text-slate-400">{when(r.createdAt)}</span></div>
          <div className="pl-6 text-xs text-slate-500">{r.result}</div>
        </li>))}</ul>
    </details>
  );
}


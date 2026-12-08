"use client";
/**
 * Face ID / Touch ID sign-in in the RyzeOS iPhone/iPad app (app 1.5+, ios/App/App/FaceId.swift). Nothing here shows
 * in a web browser or in older app builds.
 * - FaceIdSignIn: the sign-in screen's "Sign in with Face ID" button (pops up Face ID on its own when the app opens
 *   on the sign-in screen, except right after tapping Sign out).
 * - FaceIdOffer: after a password sign-in, asks once "Sign in with Face ID next time?".
 * - FaceIdSetting: My account on/off switch.
 */
import { useEffect, useState } from "react";
import { FaceId, faceIdName, hasFaceId } from "@/lib/native-app";

type Status = Awaited<ReturnType<typeof FaceId.status>>;
const DISMISSED = "ryze.faceIdOfferDismissed";
const KEY_ID = "ryze.faceIdKeyId";
const code = (e: unknown) => (e as { code?: string } | null)?.code;

function useFaceIdStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const refresh = () => { if (hasFaceId()) void FaceId.status().then(setStatus).catch(() => setStatus(null)); };
  useEffect(refresh, []);
  return [status, refresh] as const;
}

/** Ask the website for a sign-in key and lock it behind Face ID on this phone. */
async function turnOn(kind: string) {
  const r = await fetch("/api/face-id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ device: navigator.userAgent.includes("iPad") ? "iPad" : "iPhone" }) });
  const j = (await r.json().catch(() => ({}))) as { key?: string; id?: string; email?: string; error?: string };
  if (!r.ok || !j.key) throw new Error(j.error ?? "Couldn't turn it on. Try again.");
  try {
    await FaceId.save({ token: j.key, email: j.email ?? "", reason: `Turn on ${faceIdName(kind)} sign-in for RyzeOS` });
  } catch (e) {
    // Never left half on: the key the server just made is dropped again.
    await fetch("/api/face-id", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: j.key }) }).catch(() => {});
    throw e;
  }
  try { localStorage.setItem(KEY_ID, j.id ?? ""); } catch { /* private mode */ }
}

/** The phone forgets its key, and the website stops accepting it. */
async function turnOff() {
  let id = "";
  try { id = localStorage.getItem(KEY_ID) ?? ""; localStorage.removeItem(KEY_ID); } catch { /* private mode */ }
  await FaceId.remove();
  if (id) await fetch("/api/face-id", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => {});
}

export function FaceIdSignIn({ auto }: { auto: boolean }) {
  const [status] = useFaceIdStatus();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const ready = !!status?.saved && !gone;

  async function signIn() {
    if (busy || !status) return;
    setBusy(true); setMsg(null);
    try {
      const { token } = await FaceId.unlock({ reason: "Sign in to RyzeOS" });
      const r = await fetch("/api/public/face-id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: token }) });
      if (r.ok) { window.location.href = "/"; return; }
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (r.status === 401) { await FaceId.remove().catch(() => {}); setGone(true); }
      setMsg(j.error ?? "Couldn't sign in. Use your password.");
    } catch (e) {
      if (code(e) === "MISSING") setGone(true);
      else if (code(e) !== "CANCELLED") setMsg(`${faceIdName(status.kind)} didn't work. Use your password.`);
    }
    setBusy(false);
  }

  useEffect(() => {
    if (auto && status?.saved) void signIn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, status?.saved]);

  if (!ready) return msg ? <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="face-id-msg">{msg}</p> : null;
  const name = faceIdName(status!.kind);
  return (
    <div className="space-y-2" data-testid="face-id-signin">
      {msg && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{msg}</p>}
      <button type="button" onClick={signIn} disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 font-semibold text-white disabled:opacity-60">
        <FaceIcon /> {busy ? "Checking…" : `Sign in with ${name}`}
      </button>
      {status!.email && <p className="text-center text-xs text-slate-500">as {status!.email}</p>}
      <p className="pt-1 text-center text-xs text-slate-400">or use your email and password</p>
    </div>
  );
}

export function FaceIdOffer() {
  const [status, refresh] = useFaceIdStatus();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hidden, setHidden] = useState(true);
  useEffect(() => { try { setHidden(localStorage.getItem(DISMISSED) === "1"); } catch { /* private mode */ } }, []);
  if (hidden || !status?.available || status.saved) return null;
  const name = faceIdName(status.kind);
  const dismiss = () => { try { localStorage.setItem(DISMISSED, "1"); } catch { /* private mode */ } setHidden(true); };
  async function yes() {
    setBusy(true); setErr(null);
    try { await turnOn(status!.kind); refresh(); dismiss(); }
    catch (e) { if (code(e) !== "CANCELLED") setErr(e instanceof Error ? e.message : "Couldn't turn it on."); }
    setBusy(false);
  }
  return (
    <>
      <div className="fixed inset-0 z-[60] bg-slate-900/55" onClick={dismiss} />
      <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl" role="dialog" data-testid="face-id-offer">
        <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 text-violet-700"><FaceIcon /></span>
          <p className="text-base font-semibold text-slate-900">Sign in with {name} next time?</p></div>
        <p className="text-slate-600">Skip typing your password. Your password is never saved on this {navigator.userAgent.includes("iPad") ? "iPad" : "iPhone"}. You can turn it off any time in My account.</p>
        {err && <p className="rounded-md bg-red-50 px-3 py-2 text-red-800">{err}</p>}
        <button onClick={yes} disabled={busy} className="w-full rounded-xl bg-violet-700 px-4 py-3 font-semibold text-white disabled:opacity-60">{busy ? "Turning on…" : `Use ${name}`}</button>
        <button onClick={dismiss} className="w-full rounded-xl border border-slate-300 px-4 py-3 font-medium text-slate-700">Not now</button>
      </div>
    </>
  );
}

export function FaceIdSetting() {
  const [status, refresh] = useFaceIdStatus();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!status) return null;
  const name = faceIdName(status.kind);
  async function flip() {
    setBusy(true); setMsg(null);
    try {
      if (status!.saved) { await turnOff(); setMsg(`${name} sign-in is off on this device.`); }
      else { await turnOn(status!.kind); setMsg(`${name} sign-in is on. Next time, just look at your phone.`); }
      refresh();
    } catch (e) { if (code(e) !== "CANCELLED") setMsg(e instanceof Error ? e.message : "Something went wrong."); }
    setBusy(false);
  }
  return (
    <section id="face-id" className="bg-white rounded-xl border border-slate-200 p-4 space-y-2 scroll-mt-20" data-testid="face-id-setting">
      <p className="font-semibold text-slate-900">{status.kind === "none" ? "Face ID sign-in" : `${name} sign-in`}</p>
      {!status.available && !status.saved
        ? <p className="text-sm text-slate-500">Turn on Face ID or Touch ID in this device&apos;s Settings (and allow it for RyzeOS) to sign in without your password.</p>
        : <>
          <p className="text-sm text-slate-500">Sign in on this device with {name} instead of your password. Changing your password turns it off.</p>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-3 text-sm">
            <span className="font-medium text-slate-800">Use {name} to sign in</span>
            <input type="checkbox" checked={status.saved} disabled={busy} onChange={flip} className="h-5 w-5" />
          </label>
        </>}
      {msg && <p className="text-sm text-slate-600">{msg}</p>}
    </section>
  );
}

function FaceIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M9 9v1.5M15 9v1.5M12 9v4h-1M9.5 16s1 1 2.5 1 2.5-1 2.5-1" />
    </svg>
  );
}

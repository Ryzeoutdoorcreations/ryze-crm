"use client";
/**
 * The video call. Mounted once in the app layout, so a call keeps going while someone looks up a customer or a quote:
 * "Use RyzeOS" shrinks it to a small bar above the bottom tabs, and tapping the bar brings it back.
 * The call engine (daily-js) is only downloaded when someone opens a meeting.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { DailyCall, DailyParticipant } from "@daily-co/daily-js";
import type { JoinInfo } from "@/lib/meetings";
import { OPEN_MEETING } from "./join-button";

type Stage = "off" | "opening" | "ready" | "joining" | "in" | "error";
type Device = { deviceId: string; label: string; kind: string };

async function api<T>(id: string, body: object): Promise<T> {
  const r = await fetch(`/api/meetings/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Something went wrong. Try again.");
  return j as T;
}
const initials = (n: string) => n.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
const track = (p: DailyParticipant, k: "video" | "audio" | "screenVideo" | "screenAudio") => p.tracks[k]?.persistentTrack ?? null;
const showing = (p: DailyParticipant, k: "video" | "screenVideo") => p.tracks[k]?.state === "playable" || (p.local && p.tracks[k]?.state === "sendable");

function Media({ track: t, kind, mirror, contain }: { track: MediaStreamTrack | null; kind: "video" | "audio"; mirror?: boolean; contain?: boolean }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = t ? new MediaStream([t]) : null;
    if (t) void el.play().catch(() => {});
    return () => { el.srcObject = null; };
  }, [t]);
  if (kind === "audio") return <audio ref={ref} autoPlay />;
  return <video ref={ref} autoPlay muted playsInline className={`absolute inset-0 h-full w-full ${contain ? "object-contain" : "object-cover"} ${mirror ? "-scale-x-100" : ""}`} />;
}

function Tile({ p, talking, back, screen }: { p: DailyParticipant; talking: boolean; back?: boolean; screen?: boolean }) {
  const name = p.local ? "You" : p.user_name || "Guest";
  const k = screen ? "screenVideo" : "video";
  return (
    <div data-testid={screen ? "screen-tile" : "tile"} className={`relative min-h-0 min-w-0 overflow-hidden rounded-2xl bg-slate-800 ring-2 ${talking && !screen ? "ring-green-400" : "ring-transparent"}`}>
      {showing(p, k) ? <Media kind="video" track={track(p, k)} mirror={p.local && !screen && !back} contain={screen} />
        : <div className="absolute inset-0 grid place-items-center"><span className="grid h-16 w-16 place-items-center rounded-full bg-violet-700 text-xl font-semibold text-white">{initials(p.user_name || "You")}</span></div>}
      <span className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-lg bg-black/60 px-2 py-1 text-xs font-medium text-white">
        {screen ? `${p.local ? "Your" : `${name}'s`} screen` : <>{!p.audio && <span aria-label="muted">🔇 </span>}{name}</>}</span>
    </div>
  );
}

const GRID = ["grid-cols-1", "grid-cols-1", "grid-cols-1 landscape:grid-cols-2 md:grid-cols-2", "grid-cols-2", "grid-cols-2", "grid-cols-2 landscape:grid-cols-3 md:grid-cols-3", "grid-cols-2 landscape:grid-cols-3 md:grid-cols-3"];

export function MeetingDock() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("off");
  const [small, setSmall] = useState(false);
  const [info, setInfo] = useState<JoinInfo | null>(null);
  const [error, setError] = useState("");
  const [people, setPeople] = useState<DailyParticipant[]>([]);
  const [speaker, setSpeaker] = useState("");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [back, setBack] = useState(false);
  const [rec, setRec] = useState<"no" | "starting" | "on" | "failed">("no");
  const [sheet, setSheet] = useState<"" | "people" | "devices" | "leave">("");
  const [devices, setDevices] = useState<Device[]>([]);
  const [rung, setRung] = useState<string[]>([]);
  const [blocked, setBlocked] = useState("");
  const [canShare, setCanShare] = useState(false);
  const call = useRef<DailyCall | null>(null);
  const idRef = useRef("");
  const ending = useRef(false);
  const stageRef = useRef<Stage>("off");
  useEffect(() => { stageRef.current = stage; }, [stage]);

  const close = useCallback(async (msg = "") => {
    ending.current = true;
    const c = call.current;
    call.current = null;
    if (c) { try { await c.leave(); } catch {} try { await c.destroy(); } catch {} }
    setPeople([]); setSheet(""); setSmall(false); setRec("no"); setRung([]); setInfo(null); setBlocked("");
    if (msg) { setError(msg); setStage("error"); } else { setStage("off"); idRef.current = ""; }
    router.refresh();
  }, [router]);

  /** Tells RyzeOS we're in, which also makes sure the transcript is running. Tried again if Daily didn't confirm. */
  const checkIn = useCallback(async (record: boolean) => {
    const id = idRef.current;
    for (let i = 0; i < 3; i++) {
      if (!call.current || ending.current || idRef.current !== id) return;
      if (record) setRec((r) => (r === "on" ? r : "starting"));
      const ok = await api<{ transcript: boolean }>(id, { do: "arrived" }).then((r) => !record || r.transcript, () => false);
      if (ok) { if (record) setRec("on"); return; }
      await new Promise((r) => setTimeout(r, 4000));
    }
    if (record) setRec((r) => (r === "on" ? r : "failed"));
  }, []);

  const open = useCallback(async (id: string) => {
    if (idRef.current === id && ["opening", "ready", "joining", "in"].includes(stageRef.current)) { setSmall(false); return; }
    if (call.current) { setSmall(false); setBlocked("You're already in a meeting. Leave it first to join another."); return; }
    idRef.current = id; ending.current = false;
    setError(""); setBlocked(""); setSmall(false); setBack(false); setStage("opening");
    try {
      const j = await api<JoinInfo>(id, { do: "join" });
      const { default: Daily } = await import("@daily-co/daily-js");
      if (ending.current || idRef.current !== id) return;
      setInfo(j); setMic(!j.startMuted); setCam(true);
      setCanShare(typeof navigator.mediaDevices?.getDisplayMedia === "function");
      const c = Daily.createCallObject();
      call.current = c;
      const sync = () => { if (call.current === c) { const all = Object.values(c.participants()); setPeople(all); const me = all.find((p) => p.local); if (me && c.meetingState() === "joined-meeting") { setMic(!!me.audio); setCam(!!me.video); } } };
      c.on("participant-joined", sync).on("participant-updated", sync).on("participant-left", sync).on("track-started", sync).on("track-stopped", sync)
        .on("active-speaker-change", (e) => setSpeaker(e.activeSpeaker.peerId))
        .on("camera-error", (e) => setBlocked(/perm|allow/i.test(e.error?.type ?? e.errorMsg?.errorMsg ?? "") ? "Your camera or microphone is blocked. Allow both for RyzeOS in this device's settings, then come back in." : "Your camera or microphone couldn't start. Another app may be using it."))
        .on("transcription-started", () => setRec("on"))
        .on("transcription-error", () => setRec("failed"))
        // If it stops while people are still talking, carry on with a new one.
        .on("transcription-stopped", () => { if (!ending.current && call.current === c && c.meetingState() === "joined-meeting") void checkIn(j.record); })
        .on("app-message", (e) => { if ((e.data as { ryze?: string } | null)?.ryze === "end") void close(); })
        .on("left-meeting", () => { if (!ending.current && call.current === c) void close(); })
        .on("error", (e) => { console.error("meeting error", e.errorMsg); if (call.current === c && !ending.current) void close(e.error?.type === "ejected" ? "" : "The call dropped. Check your signal and join again."); });
      await c.startCamera({ startVideoOff: false, startAudioOff: false });
      if (call.current !== c) return;
      sync(); setStage("ready");
    } catch (e) {
      if (idRef.current === id && !ending.current) await close((e as Error).message || "The meeting couldn't be opened.");
    }
  }, [checkIn, close]);

  useEffect(() => {
    const on = (e: Event) => void open(String((e as CustomEvent).detail?.id ?? ""));
    window.addEventListener(OPEN_MEETING, on);
    return () => window.removeEventListener(OPEN_MEETING, on);
  }, [open]);

  const enter = async () => {
    const c = call.current;
    if (!c || !info) return;
    setStage("joining"); setBlocked("");
    try {
      await c.join({ url: info.url, token: info.token, startAudioOff: !mic, startVideoOff: !cam });
      if (call.current !== c) return;
      c.setLocalAudio(mic); c.setLocalVideo(cam);
      setPeople(Object.values(c.participants())); setStage("in");
      void checkIn(info.record);
    } catch (e) {
      console.error("meeting join", e);
      if (call.current === c) await close("Couldn't get into the meeting. Check your signal and try again.");
    }
  };

  // The phone's screen stays on during a call.
  const inCall = stage === "in";
  useEffect(() => {
    if (!inCall || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null, live = true;
    const hold = () => { if (!document.hidden) navigator.wakeLock.request("screen").then((l) => { if (live) lock = l; else void l.release(); }).catch(() => {}); };
    hold(); document.addEventListener("visibilitychange", hold);
    return () => { live = false; document.removeEventListener("visibilitychange", hold); void lock?.release().catch(() => {}); };
  }, [inCall]);
  const full = stage !== "off" && !small;
  useEffect(() => {
    if (!full) return;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = was; };
  }, [full]);

  const toggleMic = () => { const v = !mic; setMic(v); call.current?.setLocalAudio(v); };
  const toggleCam = () => { const v = !cam; setCam(v); call.current?.setLocalVideo(v); };
  const showDevices = async () => { const r = await call.current?.enumerateDevices(); setDevices((r?.devices ?? []).filter((d) => d.deviceId) as Device[]); setSheet("devices"); };
  const endAll = async () => {
    const id = idRef.current;
    try { await api(id, { do: "end" }); call.current?.sendAppMessage({ ryze: "end" }, "*"); await new Promise((r) => setTimeout(r, 300)); await close(); }
    catch (e) { setSheet(""); setBlocked((e as Error).message); }
  };
  const ring = async (ids: string[]) => { setRung((r) => [...r, ...ids]); try { await api(idRef.current, { do: "ring", people: ids }); } catch (e) { setRung((r) => r.filter((x) => !ids.includes(x))); setBlocked((e as Error).message); } };

  const sharer = people.find((p) => showing(p, "screenVideo"));
  const me = people.find((p) => p.local);
  const sharing = !!me && showing(me, "screenVideo");
  const missing = useMemo(() => { const here = new Set(people.map((p) => p.user_id)); return (info?.people ?? []).filter((p) => !here.has(p.id)); }, [people, info]);
  const order = useMemo(() => [...people].sort((a, b) => Number(a.local) - Number(b.local)), [people]);
  if (stage === "off") return null;

  const audio = people.filter((p) => !p.local).map((p) => <span key={p.session_id} className="hidden"><Media kind="audio" track={p.tracks.audio?.state === "playable" ? track(p, "audio") : null} /><Media kind="audio" track={p.tracks.screenAudio?.state === "playable" ? track(p, "screenAudio") : null} /></span>);
  const badge = info?.record && (
    <span className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-white ${rec === "failed" ? "bg-amber-600" : "bg-red-600"}`}>
      {rec === "failed" ? "No transcript" : <><span className={`h-2 w-2 rounded-full bg-white ${rec === "on" ? "animate-pulse" : "opacity-50"}`} />{rec === "on" ? "Transcript on" : "Starting transcript"}</>}</span>);

  if (small) return (
    <>
      {audio}
      <div className="fixed inset-x-3 bottom-[calc(9.75rem+env(safe-area-inset-bottom))] z-40 sm:bottom-[calc(5.75rem+env(safe-area-inset-bottom))] mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-slate-900 p-2 text-white shadow-xl print:hidden" data-testid="call-bar">
        <button type="button" onClick={() => setSmall(false)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 px-2 text-left">
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-green-400" />
          <span className="min-w-0"><span className="block truncate text-sm font-semibold">{info?.title}</span><span className="block text-xs text-white/70">{people.length} in the call · tap to go back</span></span></button>
        <button type="button" onClick={toggleMic} aria-label={mic ? "Mute" : "Unmute"} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-lg ${mic ? "bg-slate-200" : "bg-red-600"}`}>{mic ? "🎙️" : "🔇"}</button>
        <button type="button" onClick={() => { setSmall(false); setSheet("leave"); }} aria-label="Leave" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-red-600 text-lg">✕</button>
      </div>
    </>);

  const ctl = (icon: string, label: string, on: () => void, tone: "plain" | "off" | "live" | "leave" = "plain") => (
    <button type="button" onClick={on} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-[11px] font-medium text-white/90 sm:max-w-20">
      <span aria-hidden className={`grid h-12 w-12 place-items-center rounded-full text-xl ${tone === "off" || tone === "leave" ? "bg-red-600" : tone === "live" ? "bg-green-500" : "bg-slate-200"}`}>{icon}</span>{label}</button>);

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-slate-950 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-white print:hidden" role="dialog" aria-modal="true" aria-label="Video meeting" data-testid="call">
      {stage === "in" && audio}
      <header className="flex items-center gap-2 px-4 py-3">
        <p className="min-w-0 flex-1 truncate font-semibold">{info?.title ?? "Video meeting"}</p>
        {stage === "in" && badge}
        {stage === "in" && <button type="button" onClick={() => { setSheet(""); setSmall(true); }} className="min-h-10 shrink-0 rounded-full bg-white/15 px-3 text-sm font-medium">Use RyzeOS</button>}
      </header>
      {blocked && <p className="mx-4 mb-2 flex items-start gap-2 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-950"><span className="flex-1">{blocked}</span><button type="button" aria-label="Dismiss" onClick={() => setBlocked("")} className="-m-1 p-1">✕</button></p>}

      {stage === "error" && (
        <div className="m-auto max-w-sm space-y-4 px-6 text-center">
          <p className="text-lg">{error}</p>
          <button type="button" onClick={() => { const id = idRef.current; idRef.current = ""; void open(id); }} className="w-full rounded-xl bg-violet-700 px-4 py-3 font-semibold">Try again</button>
          <button type="button" onClick={() => { idRef.current = ""; setStage("off"); }} className="w-full rounded-xl bg-white/15 px-4 py-3 font-semibold">Close</button>
        </div>)}

      {(stage === "opening" || stage === "ready" || stage === "joining") && (
        <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-4 px-4 pb-4">
          <div className="grid min-h-0 flex-1">{me ? <Tile p={{ ...me, user_name: me.user_name || "You", audio: mic } as DailyParticipant} talking={false} back={back} /> : <div className="grid place-items-center rounded-2xl bg-slate-800 text-white/70">Getting your camera ready</div>}</div>
          <div className="flex justify-center gap-3">
            {ctl(mic ? "🎙️" : "🔇", mic ? "Mic on" : "Mic off", toggleMic, mic ? "plain" : "off")}{ctl(cam ? "🎥" : "🚫", cam ? "Camera on" : "Camera off", toggleCam, cam ? "plain" : "off")}
          </div>
          {info?.record && <p className="text-center text-sm text-white/80">What&apos;s said is saved as a transcript, and Onyx writes it up. Video isn&apos;t saved.</p>}
          <div className="flex gap-3">
            <button type="button" onClick={() => void close()} className="rounded-xl bg-white/15 px-5 py-3.5 font-semibold">Cancel</button>
            <button type="button" disabled={stage !== "ready"} onClick={() => void enter()} className="flex-1 rounded-xl bg-violet-700 px-4 py-3.5 text-lg font-semibold disabled:opacity-60">{stage === "joining" ? "Joining" : "Join meeting"}</button>
          </div>
        </div>)}

      {stage === "in" && (
        <>
          {sharer ? (
            <div className="flex min-h-0 flex-1 flex-col gap-2 px-2 landscape:flex-row md:flex-row">
              <div className="grid min-h-0 min-w-0 flex-1"><Tile p={sharer} talking={false} screen /></div>
              <div className="flex shrink-0 gap-2 overflow-auto p-0.5 landscape:w-44 landscape:flex-col md:w-52 md:flex-col">{order.map((p) => <div key={p.session_id} className="grid h-24 w-32 shrink-0 landscape:w-full md:h-32 md:w-full"><Tile p={p} talking={speaker === p.session_id} back={back} /></div>)}</div>
            </div>
          ) : (
            <div className={`grid min-h-0 flex-1 gap-2 overflow-y-auto px-2 py-0.5 ${order.length > 6 ? "auto-rows-[minmax(9rem,1fr)] grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" : `auto-rows-fr ${GRID[order.length]}`}`}>
              {order.map((p) => <Tile key={p.session_id} p={p} talking={speaker === p.session_id} back={back} />)}
            </div>)}
          {order.length === 1 && <p className="px-4 pt-2 text-center text-sm text-white/80">You&apos;re the first one here.</p>}
          <footer className="mx-auto flex w-full max-w-2xl gap-1 px-3 pb-3 pt-3 sm:justify-center">
            {ctl(mic ? "🎙️" : "🔇", mic ? "Mute" : "Unmute", toggleMic, mic ? "plain" : "off")}
            {ctl(cam ? "🎥" : "🚫", cam ? "Camera" : "Camera off", toggleCam, cam ? "plain" : "off")}
            {canShare ? ctl("🖥️", sharing ? "Stop" : "Share", () => (sharing ? call.current?.stopScreenShare() : call.current?.startScreenShare()), sharing ? "live" : "plain")
              : ctl("🔄", "Flip", () => { void call.current?.cycleCamera({ preferDifferentFacingMode: true }).then(() => setBack((b) => !b)).catch(() => {}); })}
            {ctl("👥", `People ${people.length}`, () => setSheet("people"))}
            {ctl("✕", "Leave", () => setSheet("leave"), "leave")}
          </footer>
        </>)}

      {sheet && (
        <div className="absolute inset-0 z-10 flex items-end justify-center sm:items-center">
          <button type="button" aria-label="Close" onClick={() => setSheet("")} className="absolute inset-0 bg-black/60" />
          <div className="relative max-h-[75%] w-full max-w-md space-y-3 overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-slate-900 sm:rounded-3xl">
            {sheet === "leave" && (<>
              <p className="text-lg font-semibold">Leave the meeting?</p>
              <button type="button" onClick={() => void close()} className="w-full rounded-xl bg-slate-900 px-4 py-3.5 font-semibold text-white">Leave</button>
              {info?.manage && <button type="button" onClick={() => void endAll()} className="w-full rounded-xl bg-red-600 px-4 py-3.5 font-semibold text-white">End for everyone</button>}
              <button type="button" onClick={() => setSheet("")} className="w-full rounded-xl border border-slate-300 px-4 py-3.5 font-semibold text-slate-700">Stay</button>
            </>)}
            {sheet === "people" && (<>
              <p className="text-lg font-semibold">In the call</p>
              <ul className="divide-y divide-slate-100">{people.map((p) => <li key={p.session_id} className="flex items-center gap-2 py-2.5"><span className="flex-1 truncate">{p.user_name || "You"}{p.local ? " (you)" : ""}</span><span className="text-sm text-slate-500">{p.audio ? "Mic on" : "Muted"}</span></li>)}</ul>
              {missing.length > 0 && (<>
                <div className="flex items-center justify-between pt-1"><p className="font-semibold">Not here yet</p>{missing.length > 1 && <button type="button" onClick={() => void ring(missing.map((m) => m.id).filter((x) => !rung.includes(x)))} className="min-h-10 text-sm font-medium text-violet-700">Alert all</button>}</div>
                <ul className="divide-y divide-slate-100">{missing.map((m) => <li key={m.id} className="flex items-center gap-2 py-1.5"><span className="flex-1 truncate">{m.name}</span>
                  <button type="button" disabled={rung.includes(m.id)} onClick={() => void ring([m.id])} className="min-h-10 rounded-full border border-violet-300 px-3 text-sm font-medium text-violet-800 disabled:border-slate-200 disabled:text-slate-500">{rung.includes(m.id) ? "Alerted" : "🔔 Alert"}</button></li>)}</ul>
              </>)}
              <button type="button" onClick={() => void showDevices()} className="w-full rounded-xl border border-slate-300 px-4 py-3 font-medium text-slate-700">Change camera or microphone</button>
            </>)}
            {sheet === "devices" && (<>
              <p className="text-lg font-semibold">Camera and microphone</p>
              {(["videoinput", "audioinput", "audiooutput"] as const).map((k) => { const l = devices.filter((d) => d.kind === k); return l.length > 0 && (
                <label key={k} className="block space-y-1 text-sm font-medium text-slate-700"><span>{k === "videoinput" ? "Camera" : k === "audioinput" ? "Microphone" : "Speaker"}</span>
                  <select defaultValue="" onChange={(e) => { const d = e.target.value; if (d) void (k === "audiooutput" ? call.current?.setOutputDeviceAsync({ outputDeviceId: d }) : call.current?.setInputDevicesAsync(k === "videoinput" ? { videoDeviceId: d } : { audioDeviceId: d }))?.catch(() => setBlocked("That one couldn't be used.")); }} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base">
                    <option value="">Keep the one in use</option>{l.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || "Unnamed"}</option>)}</select></label>); })}
              <button type="button" onClick={() => setSheet("")} className="w-full rounded-xl bg-slate-900 px-4 py-3 font-semibold text-white">Done</button>
            </>)}
          </div>
        </div>)}
    </div>
  );
}

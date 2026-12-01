"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { uploadMedia, uploadPhoto, type PhotoTarget, type Spot } from "@/components/job-photo-upload";

export type TagOption = { key: string; label: string };
export type ReqOption = { id: string; name: string; phase: string; help: string | null; requiredToBook?: boolean };

/**
 * The quick camera: full screen, tap the shutter as many times as you like. Each shot uploads in the background
 * with its tag, required-photo slot, the time and the phone's GPS spot. A Video button records with the phone's own camera.
 * If the browser can't open the camera here (old phone, permission off), it falls back to the phone's camera app.
 */
export function Camera({ target, tags, requirements, start, onClose }: {
  target: Omit<PhotoTarget, "tag" | "requirementId">; tags: TagOption[]; requirements: ReqOption[];
  start: { tag: string; requirementId?: string | null }; onClose: (uploaded: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const spot = useRef<Spot>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [tag, setTag] = useState(start.tag);
  const [reqId, setReqId] = useState<string | null>(start.requirementId ?? null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [failed, setFailed] = useState("");
  const [ready, setReady] = useState(false);
  const [shots, setShots] = useState<{ url: string; state: "up" | "ok" | "err" }[]>([]);
  const [flash, setFlash] = useState(false);
  const [videoStatus, setVideoStatus] = useState("");
  const [errors, setErrors] = useState("");
  const [gps, setGps] = useState<"wait" | "ok" | "off">("wait");
  const pending = shots.filter((s) => s.state === "up").length + (videoStatus ? 1 : 0);
  const reqs = requirements.filter((r) => r.phase === tag);

  // Camera on
  useEffect(() => {
    let stop = false;
    (async () => {
      setReady(false);
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera api");
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
        if (stop) { s.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = s;
        if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => {}); }
        setReady(true); setFailed("");
      } catch { setFailed("The camera couldn't open here. Use the button below to take photos with your phone's camera instead."); }
    })();
    return () => { stop = true; };
  }, [facing]);
  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  // Where the phone is (for every photo's GPS tag)
  useEffect(() => {
    if (!navigator.geolocation) { setGps("off"); return; }
    const id = navigator.geolocation.watchPosition(
      (p) => { spot.current = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }; setGps("ok"); },
      () => setGps("off"), { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 });
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  const send = useCallback((file: File, takenAt: number) => {
    const url = URL.createObjectURL(file);
    const t = { ...target, tag, requirementId: reqId };
    // A photo picked from the library may be old and from somewhere else: only tag GPS on fresh ones.
    const where = Date.now() - takenAt < 120_000 ? spot.current : null;
    setShots((s) => [...s, { url, state: "up" }]);
    queue.current = queue.current.then(async () => {
      const err = await uploadPhoto(file, t, where, takenAt);
      setShots((s) => s.map((x) => (x.url === url ? { ...x, state: err ? "err" : "ok" } : x)));
      if (err) setErrors(err);
    });
  }, [target, tag, reqId]);

  const snap = async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    setFlash(true); setTimeout(() => setFlash(false), 120);
    navigator.vibrate?.(30);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
    if (blob) send(new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" }), Date.now());
  };

  const fromPhone = async (files: FileList | null, isVideo: boolean) => {
    if (!files?.length) return;
    const list = [...files];
    if (!isVideo && list.every((f) => f.type.startsWith("image/"))) { list.forEach((f) => send(f, f.lastModified || Date.now())); return; }
    const t = { ...target, tag, requirementId: reqId };
    const where = spot.current;
    setVideoStatus("Uploading video…");
    queue.current = queue.current.then(async () => {
      const err = await uploadMedia(list, t, { spot: where, onProgress: (_n, f) => f !== undefined && setVideoStatus(`Uploading video… ${Math.round(f * 100)}%`) });
      setVideoStatus(""); if (err) setErrors(err);
      else setShots((s) => [...s, { url: "", state: "ok" }]);
    });
  };

  const close = async () => {
    await queue.current;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    shots.forEach((s) => s.url && URL.revokeObjectURL(s.url));
    onClose(shots.filter((s) => s.state === "ok").length);
  };
  const last = [...shots].reverse().find((s) => s.url);
  const chip = (on: boolean) => `shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${on ? "bg-white text-slate-900" : "bg-white/15 text-white"}`;

  return createPortal(
    <div className="fixed inset-0 z-[120] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label="Camera">
      <div className="flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={close} className="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold">
          {pending ? `Uploading ${pending}…` : shots.length ? `Done (${shots.filter((s) => s.state === "ok").length})` : "Close"}</button>
        <span className={`ml-auto text-xs ${gps === "ok" ? "text-green-300" : "text-white/60"}`}>{gps === "ok" ? "📍 GPS on" : gps === "wait" ? "📍 Finding GPS…" : "📍 No GPS"}</span>
        {ready && <button type="button" onClick={() => setFacing(facing === "environment" ? "user" : "environment")} aria-label="Flip camera" className="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-lg">⟲</button>}
      </div>
      <div className="flex gap-1.5 overflow-x-auto px-3 pb-2" role="group" aria-label="Tag">
        {tags.map((t) => <button key={t.key} type="button" onClick={() => { setTag(t.key); setReqId(null); }} className={chip(tag === t.key)}>{t.label}</button>)}
      </div>
      {reqs.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto px-3 pb-2" role="group" aria-label="Which photo">
          <button type="button" onClick={() => setReqId(null)} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${!reqId ? "border-amber-300 bg-amber-300 text-slate-900" : "border-white/30 text-white/80"}`}>Other</button>
          {reqs.map((r) => <button key={r.id} type="button" onClick={() => setReqId(r.id)} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${reqId === r.id ? "border-amber-300 bg-amber-300 text-slate-900" : "border-white/30 text-white/80"}`}>{r.name}</button>)}
        </div>
      )}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <video ref={video} playsInline muted autoPlay className={`h-full w-full object-cover ${ready ? "" : "opacity-0"}`} />
        {flash && <div className="absolute inset-0 bg-white/70" />}
        {!ready && !failed && <p className="absolute inset-0 grid place-items-center text-sm text-white/70">Opening camera…</p>}
        {failed && <div className="absolute inset-0 grid place-items-center p-6 text-center">
          <div className="space-y-4"><p className="text-sm text-white/80">{failed}</p>
            <label className="inline-block cursor-pointer rounded-full bg-white px-5 py-3 font-semibold text-slate-900">📷 Take photos
              <input type="file" accept="image/*" capture="environment" multiple className="sr-only" data-shrunk="1" onChange={(e) => { fromPhone(e.target.files, false); e.target.value = ""; }} /></label></div></div>}
        {reqId && <p className="absolute left-3 right-3 top-2 rounded-lg bg-black/55 px-3 py-1.5 text-center text-sm">{requirements.find((r) => r.id === reqId)?.name}
          {requirements.find((r) => r.id === reqId)?.help && <span className="block text-xs text-white/70">{requirements.find((r) => r.id === reqId)?.help}</span>}</p>}
        {(errors || videoStatus) && <p className={`absolute bottom-2 left-3 right-3 rounded-lg px-3 py-1.5 text-center text-sm ${errors ? "bg-red-600" : "bg-black/60"}`}>{errors || videoStatus}</p>}
      </div>
      <div className="grid grid-cols-3 items-center px-6 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="relative h-14 w-14 overflow-hidden rounded-lg bg-white/10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {last && <img src={last.url} alt="Last photo" className="h-full w-full object-cover" />}
          {shots.length > 0 && <span className="absolute right-0.5 top-0.5 rounded-full bg-violet-600 px-1.5 text-xs font-semibold">{shots.length}</span>}
        </div>
        <button type="button" onClick={snap} disabled={!ready} aria-label="Take photo" className="mx-auto grid h-20 w-20 place-items-center rounded-full border-4 border-white disabled:opacity-40">
          <span className="h-16 w-16 rounded-full bg-white active:scale-90 transition-transform" /></button>
        <div className="flex flex-col items-end gap-2">
          <label className="cursor-pointer rounded-full bg-white/15 px-3 py-1.5 text-sm font-medium">🎥 Video
            <input type="file" accept="video/*" capture="environment" className="sr-only" onChange={(e) => { fromPhone(e.target.files, true); e.target.value = ""; }} /></label>
          <label className="cursor-pointer rounded-full bg-white/15 px-3 py-1.5 text-sm font-medium">🖼 Library
            <input type="file" accept="image/*,video/*" multiple className="sr-only" data-shrunk="1" onChange={(e) => { fromPhone(e.target.files, false); e.target.value = ""; }} /></label>
        </div>
      </div>
    </div>, document.body);
}

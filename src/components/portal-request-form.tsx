"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { thumbOf } from "@/components/job-photo-upload";
import { MAX_REQUEST_PHOTOS } from "@/lib/warranty-photo-limits";
import { requestPhotosDoneAction, requestServiceAction } from "@/app/portal/actions";

/*
 * The portal's "Request a service visit" form with photos, and "Add photos" on a request that's already in (David 2026-12-31).
 * The request is saved first and the photos follow one at a time, so a weak signal never loses the request itself.
 */

type Pic = { key: string; url: string; blob: Blob; thumb: Blob | null; takenAt: number };
const primary = "inline-flex w-full items-center justify-center rounded-xl bg-violet-700 px-5 py-3 text-base font-semibold text-white active:bg-violet-800 disabled:opacity-60 sm:w-auto";
const count = (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`;

/** Any photo the phone can open, as a JPEG with its longest side 1600px (a phone photo is often over the upload limit). */
async function toJpeg(file: File): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
  } catch { return null; }
}

async function send(callId: string, p: Pic): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      const f = new FormData();
      f.set("callId", callId); f.set("takenAt", String(p.takenAt));
      f.set("photo", new File([p.blob], "photo.jpg", { type: "image/jpeg" }));
      if (p.thumb) f.set("thumb", new File([p.thumb], "thumb.jpg", { type: "image/jpeg" }));
      const r = await fetch("/portal/request-photo", { method: "POST", body: f });
      if (r.ok) return "";
      if (r.status < 500 || attempt >= 2) return (await r.json().catch(() => ({}))).error ?? "The upload didn't go through.";
    } catch { if (attempt >= 2) return "Check your signal and try again."; }
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
}

/** Picked photos, and sending them to a request. Photos that didn't go through stay picked so they can be sent again. */
function usePhotos(max: number) {
  const [pics, setPics] = useState<Pic[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [note, setNote] = useState("");
  const urls = useRef<string[]>([]);
  useEffect(() => { const list = urls.current; return () => list.forEach((u) => URL.revokeObjectURL(u)); }, []);

  async function add(files: File[]) {
    if (!files.length) return;
    const room = max - pics.length;
    setPreparing(true); setNote("");
    let bad = 0;
    for (const file of files.slice(0, room)) {
      const blob = await toJpeg(file);
      if (!blob) { bad++; continue; }
      const url = URL.createObjectURL(blob);
      urls.current.push(url);
      const pic = { key: url, url, blob, thumb: await thumbOf(blob), takenAt: file.lastModified || Date.now() };
      setPics((cur) => [...cur, pic]);
    }
    setPreparing(false);
    setNote([bad ? `${count(bad)} couldn't be opened. Try a JPEG, or take a new picture.` : "", files.length > room ? `You can send up to ${MAX_REQUEST_PHOTOS} photos with a request.` : ""].filter(Boolean).join(" "));
  }

  async function upload(callId: string, onProgress: (done: number, of: number) => void) {
    setNote("");
    let error = "", done = 0;
    const failed: Pic[] = [];
    for (const p of pics) {
      onProgress(done + 1, pics.length);
      const e = await send(callId, p);
      if (e) { error = e; failed.push(p); }
      done++;
    }
    setPics(failed);
    return { sent: pics.length - failed.length, failed: failed.length, error };
  }
  return { pics, preparing, note, add, upload, clear: () => { setPics([]); setNote(""); }, remove: (key: string) => setPics((cur) => cur.filter((p) => p.key !== key)), room: max - pics.length };
}

function Picker({ ph, busy }: { ph: ReturnType<typeof usePhotos>; busy: boolean }) {
  return (<>
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {ph.pics.map((p, i) => (
        <li key={p.key} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
          {!busy && <button type="button" onClick={() => ph.remove(p.key)} aria-label={`Remove photo ${i + 1}`} className="absolute right-0 top-0 grid h-11 w-11 place-items-center">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-black/65 text-sm text-white">✕</span></button>}
        </li>))}
      {ph.room > 0 && !busy && (
        <li><label className="flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-violet-300 bg-violet-50/50 text-center text-sm font-medium text-violet-800 focus-within:ring-2 focus-within:ring-violet-500 active:bg-violet-100">
          <span className="text-2xl leading-none" aria-hidden>📷</span>{ph.preparing ? "Loading…" : ph.pics.length ? "Add more" : "Add photos"}
          <input type="file" accept="image/*" multiple disabled={ph.preparing} className="sr-only" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; ph.add(files); }} />
        </label></li>)}
    </ul>
    {ph.note && <p role="alert" className="text-sm text-amber-800">{ph.note}</p>}
  </>);
}

const doneUrl = (msg: string) => `/portal?tab=warranty&ok=${encodeURIComponent(msg)}`;

export function PortalRequestForm({ projects, phone }: { projects: { id: string; label: string }[]; phone: string | null }) {
  const router = useRouter();
  const ph = usePhotos(MAX_REQUEST_PHOTOS);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  // Set once the request itself is in: from then on only the photos are left to send.
  const [made, setMade] = useState<{ id: string; number: number } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy("Sending…"); setError("");
    try {
      let call = made;
      if (!call) {
        const r = await requestServiceAction(data);
        if ("error" in r) { setError(r.error); setBusy(""); return; }
        call = r; setMade(r);
      }
      const up = await ph.upload(call.id, (n, of) => setBusy(`Sending photo ${n} of ${of}…`));
      if (up.sent) await requestPhotosDoneAction(call.id, false).catch(() => {});
      if (up.failed) { setError(`Your request #${call.number} is in, but ${count(up.failed)} didn't upload. ${up.error}`); setBusy(""); return; }
      finish(call.number);
    } catch { setError("That didn't go through. Check your signal and try again."); setBusy(""); }
  }
  // Back to an empty form (Next keeps this component when only the ?ok= message changes), with the message at the top in view.
  const finish = (number: number) => {
    setMade(null); setBusy(""); setError(""); ph.clear();
    router.replace(doneUrl(`Thanks! Service request #${number} is in. Our team will reach out to schedule a visit.`)); router.refresh();
    window.scrollTo({ top: 0 });
  };

  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      {!made && (<>
        {projects.length > 1 && (
          <label className="block text-sm font-medium text-slate-700">Which project?
            <select name="jobId" className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base">
              {projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select></label>)}
        {projects.length === 1 && <input type="hidden" name="jobId" value={projects[0].id} />}
        <label className="block text-sm font-medium text-slate-700">What&apos;s going on?
          <textarea name="issue" required rows={4} placeholder="e.g. A few pavers by the back door have sunk a little." className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-3 text-base" /></label>
      </>)}
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">Photos of the problem <span className="font-normal text-slate-500">(optional)</span></p>
        <p className="text-sm text-slate-500">One close up and one from farther back helps us bring the right materials.</p>
        <Picker ph={ph} busy={!!busy} />
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {(!made || ph.pics.length > 0 || busy) && <button disabled={!!busy || ph.preparing} aria-busy={!!busy} className={primary}>{busy || (made ? "Send the photos again" : "Send request")}</button>}
        {made && !busy && <button type="button" onClick={() => finish(made.number)} className="py-3 text-base font-medium text-violet-700">Finish without them</button>}
      </div>
      {phone && <p className="text-sm text-slate-500">Urgent? Call us at {phone}.</p>}
    </form>
  );
}

/** "Add photos" on a request that's already in and still open. */
export function PortalAddPhotos({ callId, number, room }: { callId: string; number: number; room: number }) {
  const router = useRouter();
  const ph = usePhotos(room);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function go() {
    setBusy("Sending…"); setError("");
    try {
      const up = await ph.upload(callId, (n, of) => setBusy(`Sending photo ${n} of ${of}…`));
      if (up.sent) await requestPhotosDoneAction(callId, true).catch(() => {});
      if (up.failed) setError(`${count(up.failed)} didn't upload. ${up.error}`);
      else { setOpen(false); router.replace(doneUrl(`Thanks! We added ${count(up.sent)} to request #${number}.`)); window.scrollTo({ top: 0 }); }
      router.refresh();
    } catch { setError("That didn't go through. Check your signal and try again."); }
    setBusy("");
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="min-h-11 text-sm font-semibold text-violet-700">📷 Add photos</button>;
  return (
    <div className="space-y-2 pt-1">
      <Picker ph={ph} busy={!!busy} />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex items-center gap-4">
        {(ph.pics.length > 0 || busy) && <button type="button" onClick={go} disabled={!!busy || ph.preparing} aria-busy={!!busy} className={primary}>{busy || `Send ${count(ph.pics.length)}`}</button>}
        {!busy && <button type="button" onClick={() => setOpen(false)} className="min-h-11 text-sm font-medium text-slate-600">Cancel</button>}
      </div>
    </div>
  );
}

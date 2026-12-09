"use client";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Camera, type ReqOption } from "@/components/photos/camera";
import { MarkupEditor } from "@/components/photos/markup-editor";
import { uploadMedia } from "@/components/job-photo-upload";
import { deletePhotoAction, photoShareAction, updatePhotoAction } from "@/app/(app)/photos/actions";

export type BoardPhoto = {
  id: string; tag: string; tagLabel: string; requirementId: string | null; area: string | null; caption: string | null;
  when: string; day: string; by: string | null; mine: boolean; jobId: string | null; jobLabel: string | null;
  lat: number | null; lng: number | null; markedUp: boolean; shared: boolean; v: number; video: boolean; duration: number | null;
};
type Job = { id: string; label: string; open: boolean };
const TAG_LABELS: Record<string, string> = { site_survey: "Site survey", before: "Before", during: "During", after: "After", issue: "Issue" };
const JOB_TAGS = ["before", "during", "after"];
const TAG_DOT: Record<string, string> = { site_survey: "bg-sky-500", before: "bg-amber-500", during: "bg-violet-500", after: "bg-green-600", issue: "bg-red-500" };

const src = (p: BoardPhoto, thumb = false) => `/api/job-photos/${p.id}?v=${p.v}${thumb ? "&thumb=1" : ""}`;
const mins = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "");

/**
 * Photos and videos, CompanyCam style: required photo checklist, quick camera, filter by tag, a timeline by day,
 * a full-screen viewer with markup, and (on the customer) the customer photo page link.
 */
export function PhotoBoard({ photos, requirements, customerId, jobs = [], jobId, access, tags, share, defaultTag, later = [] }: {
  photos: BoardPhoto[]; requirements: ReqOption[]; customerId: string; jobs?: Job[]; jobId?: string;
  access: "manage" | "add" | "view"; tags: string[]; share?: { token: string; viewedAt: string | null } | null; defaultTag?: string;
  /** Tags whose required photos aren't due yet (After photos before the install is done): listed, but not counted as missing. */
  later?: string[];
}) {
  const router = useRouter();
  const [filter, setFilter] = useState("all");
  // Job photos taken from the customer page go on their current job.
  const [fileJob, setFileJob] = useState<string | null>(jobId ?? jobs.find((j) => j.open)?.id ?? jobs[0]?.id ?? null);
  const [camera, setCamera] = useState<{ tag: string; requirementId?: string | null } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const canAdd = access !== "view";
  const tagOptions = tags.map((k) => ({ key: k, label: TAG_LABELS[k] ?? k }));
  // A customer with no job yet only needs the site survey photos.
  const reqs = requirements.filter((r) => tags.includes(r.phase) && (jobId || jobs.length || !JOB_TAGS.includes(r.phase)));
  const target = (tag: string) => ({ customerId, jobId: jobId ?? (tag === "site_survey" ? null : fileJob) });

  // Required photos: site survey counts on the customer, job photos on the job they're filed under.
  const have = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of photos) if (p.requirementId && (!JOB_TAGS.includes(p.tag) || !fileJob || p.jobId === fileJob)) m.set(p.requirementId, (m.get(p.requirementId) ?? 0) + 1);
    return m;
  }, [photos, fileJob]);
  const missing = reqs.filter((r) => !have.get(r.id) && !later.includes(r.phase)).length;
  const dueLater = reqs.filter((r) => !have.get(r.id) && later.includes(r.phase)).length;

  const shown = filter === "all" ? photos : filter === "shared" ? photos.filter((p) => p.shared) : filter === "video" ? photos.filter((p) => p.video) : photos.filter((p) => p.tag === filter);
  const days = useMemo(() => {
    const m = new Map<string, BoardPhoto[]>();
    for (const p of shown) m.set(p.day, [...(m.get(p.day) ?? []), p]);
    return [...m];
  }, [shown]);
  const count = (k: string) => photos.filter((p) => p.tag === k).length;
  const idx = open ? shown.findIndex((p) => p.id === open) : -1;
  const cur = idx >= 0 ? shown[idx] : null;

  const upload = (files: FileList | null) => uploadFor(files, defaultTag ?? tags[0], null);
  const uploadFor = async (files: FileList | null, tag: string, requirementId: string | null) => {
    if (!files?.length) return;
    const list = [...files];
    setError(""); setStatus(`Uploading 0 of ${list.length}…`);
    const err = await uploadMedia(list, { ...target(tag), tag, requirementId }, { onProgress: (n, f) => setStatus(f === undefined ? `Uploading ${n} of ${list.length}…` : `Uploading video… ${Math.round(f * 100)}%`) });
    setStatus(""); setError(err); router.refresh();
  };

  return (
    <div className="space-y-4">
      {canAdd && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setCamera({ tag: defaultTag ?? tags[0] })} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white active:bg-violet-800 sm:flex-none">
            📷 Take photos</button>
          <label className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-medium text-slate-800 sm:flex-none ${status ? "opacity-60" : ""}`}>
            ⬆ Upload
            <input type="file" accept="image/*,video/*" multiple className="sr-only" data-shrunk="1" disabled={!!status} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} /></label>
          {!jobId && jobs.length > 1 && (
            <label className="flex w-full items-center gap-2 text-sm text-slate-600">Job photos go on
              <select value={fileJob ?? ""} onChange={(e) => setFileJob(e.target.value || null)} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm">
                {jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}</select></label>)}
          {status && <p className="w-full text-sm text-slate-600">{status}</p>}
        </div>
      )}
      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {reqs.length > 0 && (
        <details open={missing > 0 && photos.length < 6} className="group rounded-xl border border-slate-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3">
            <span className="font-semibold text-slate-900">Required photos</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${missing ? "bg-amber-100 text-amber-800" : dueLater ? "bg-slate-100 text-slate-600" : "bg-green-100 text-green-800"}`}>{missing ? `${missing} missing` : dueLater ? `${dueLater} due after install` : "All done ✓"}</span>
            <span className="ml-auto text-slate-400 transition-transform group-open:rotate-90" aria-hidden>›</span>
          </summary>
          <div className="space-y-3 border-t border-slate-100 px-4 py-3">
            {tags.filter((t) => reqs.some((r) => r.phase === t)).map((t) => (
              <div key={t}>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{TAG_LABELS[t]}</p>
                <ul className="divide-y divide-slate-100">{reqs.filter((r) => r.phase === t).map((r) => {
                  const n = have.get(r.id) ?? 0;
                  return (
                    <li key={r.id} className="flex items-center gap-3 py-2">
                      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${n ? "bg-green-600 text-white" : "border-2 border-slate-300"}`}>{n ? "✓" : ""}</span>
                      <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-900">{r.name}
                        {r.requiredToBook && <span className={`ml-1.5 inline-block whitespace-nowrap rounded-full px-1.5 py-0.5 align-middle text-[10px] font-semibold ${n ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>Needed to book install</span>}</span>
                        {r.help && <span className="block text-xs text-slate-500">{r.help}</span>}</span>
                      {n > 0 && <button type="button" onClick={() => setFilter(t)} className="text-xs text-slate-500">{n} photo{n === 1 ? "" : "s"}</button>}
                      {canAdd && (r.requiredToBook
                        // A screenshot comes from the photo library, not the camera.
                        ? <label className={`shrink-0 cursor-pointer rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-800 active:bg-slate-200 ${status ? "opacity-60" : ""}`}>⬆ {n ? "Another" : "Upload"}
                            <input type="file" accept="image/*" className="sr-only" data-shrunk="1" disabled={!!status} onChange={(e) => { uploadFor(e.target.files, t, r.id); e.target.value = ""; }} /></label>
                        : <button type="button" onClick={() => setCamera({ tag: t, requirementId: r.id })} className="shrink-0 rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-800 active:bg-slate-200">📷 {n ? "More" : "Take"}</button>)}
                    </li>);
                })}</ul>
              </div>))}
          </div>
        </details>
      )}

      {share !== undefined && <ShareCard customerId={customerId} share={share} picked={photos.filter((p) => p.shared).length} canEdit={canAdd} />}

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {[["all", "All", photos.length], ...tags.map((k) => [k, TAG_LABELS[k], count(k)] as const),
          ...(photos.some((p) => p.video) ? [["video", "Videos", photos.filter((p) => p.video).length] as const] : []),
          ...(share !== undefined ? [["shared", "★ Customer page", photos.filter((p) => p.shared).length] as const] : [])]
          .filter(([k, , n]) => k === "all" || n || k === filter).map(([k, l, n]) => (
          <button key={k} type="button" onClick={() => setFilter(String(k))} className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${filter === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>
            {l} <span className="opacity-60">{n}</span></button>))}
      </div>

      {days.length ? days.map(([day, list]) => (
        <section key={day}>
          <h3 className="mb-1.5 px-1 text-sm font-semibold text-slate-500">{day} <span className="font-normal text-slate-400">{list.length}</span></h3>
          <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-5">
            {list.map((p) => (
              <li key={p.id}><button type="button" onClick={() => setOpen(p.id)} className="relative block aspect-square w-full overflow-hidden rounded-lg bg-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src(p, true)} alt={`${p.tagLabel}${p.area ? `: ${p.area}` : ""}`} loading="lazy" className="h-full w-full object-cover" />
                {p.video && <span className="absolute inset-0 grid place-items-center"><span className="grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white">▶</span></span>}
                <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  <span className={`h-1.5 w-1.5 rounded-full ${TAG_DOT[p.tag] ?? "bg-slate-400"}`} />{p.tagLabel}{p.video && p.duration ? ` · ${mins(p.duration)}` : ""}</span>
                {(p.shared || p.markedUp) && <span className="absolute right-1 top-1 rounded bg-black/60 px-1 text-[11px] text-white">{p.shared ? "★" : ""}{p.markedUp ? "✎" : ""}</span>}
              </button></li>))}
          </ul>
        </section>
      )) : <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
        {filter === "all" ? (canAdd ? "No photos yet. Tap Take photos to start." : "No photos yet.") : "No photos here yet."}</p>}

      {camera && <Camera target={target(camera.tag)} tags={tagOptions} requirements={reqs} start={camera}
        onClose={(n) => { setCamera(null); if (n) router.refresh(); }} />}
      {cur && <Viewer key={cur.id} p={cur} pos={`${idx + 1} / ${shown.length}`} access={access} jobs={jobId ? [] : jobs} requirements={requirements} tags={tagOptions} showShare={share !== undefined}
        onPrev={idx > 0 ? () => setOpen(shown[idx - 1].id) : undefined} onNext={idx < shown.length - 1 ? () => setOpen(shown[idx + 1].id) : undefined}
        onClose={() => setOpen(null)} onChanged={() => router.refresh()} />}
    </div>
  );
}

function Viewer({ p, pos, access, jobs, requirements, tags, showShare, onPrev, onNext, onClose, onChanged }: {
  p: BoardPhoto; pos: string; access: "manage" | "add" | "view"; jobs: Job[]; requirements: ReqOption[]; tags: { key: string; label: string }[]; showShare: boolean;
  onPrev?: () => void; onNext?: () => void; onClose: () => void; onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [markup, setMarkup] = useState(false);
  const [tag, setTag] = useState(p.tag);
  const [reqId, setReqId] = useState(p.requirementId ?? "");
  const [job, setJob] = useState(p.jobId ?? "");
  const [caption, setCaption] = useState(p.caption ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shared, setShared] = useState(p.shared);
  const canChange = access === "manage" || (access === "add" && p.mine);
  const run = async (f: () => Promise<{ error?: string }>, after?: () => void) => {
    setBusy(true); setError("");
    const r = await f();
    setBusy(false);
    if (r.error) setError(r.error); else { after?.(); onChanged(); }
  };
  const btn = "rounded-full bg-white/15 px-3 py-2 text-sm font-medium active:bg-white/25 disabled:opacity-40";

  return createPortal(
    <div className="fixed inset-0 z-[110] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label="Photo">
      <div className="flex items-center gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 text-sm">
        <span className="font-semibold">{p.tagLabel}{p.area ? ` · ${p.area}` : ""}</span>
        <span className="ml-auto text-white/60">{pos}</span>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full bg-white/15">✕</button>
      </div>
      <div className="relative flex flex-1 min-h-0 items-center justify-center">
        {p.video
          ? <video src={src(p)} poster={src(p, true)} controls playsInline className="max-h-full max-w-full" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={src(p)} alt={p.caption ?? p.tagLabel} className="max-h-full max-w-full object-contain" />}
        {onPrev && <button type="button" onClick={onPrev} aria-label="Previous" className="absolute left-2 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl">‹</button>}
        {onNext && <button type="button" onClick={onNext} aria-label="Next" className="absolute right-2 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl">›</button>}
      </div>
      <div className="space-y-2 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <p className="text-xs text-white/70">
          {p.when}{p.by ? ` · ${p.by}` : ""}{p.jobLabel ? ` · ${p.jobLabel}` : ""}
          {p.lat !== null && p.lng !== null && <> · <a href={`https://maps.google.com/?q=${p.lat},${p.lng}`} target="_blank" rel="noreferrer" className="underline">📍 Map</a></>}
          {p.markedUp && <> · <a href={`/api/job-photos/${p.id}?original=1`} target="_blank" rel="noreferrer" className="underline">Original</a></>}
        </p>
        {p.caption && !editing && <p className="text-sm">{p.caption}</p>}
        {editing && (
          <div className="space-y-2 rounded-xl bg-white/10 p-3 text-sm">
            <div className="flex flex-wrap gap-1.5">{tags.map((t) => <button key={t.key} type="button" onClick={() => { setTag(t.key); setReqId(""); }} className={`rounded-full px-3 py-1 ${tag === t.key ? "bg-white text-slate-900" : "bg-white/15"}`}>{t.label}</button>)}</div>
            {requirements.some((r) => r.phase === tag) && (
              <select value={reqId} onChange={(e) => setReqId(e.target.value)} className="w-full rounded-lg bg-white px-2 py-2 text-slate-900">
                <option value="">Not a required photo</option>
                {requirements.filter((r) => r.phase === tag).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>)}
            {jobs.length > 0 && (
              <select value={job} onChange={(e) => setJob(e.target.value)} className="w-full rounded-lg bg-white px-2 py-2 text-slate-900">
                <option value="">Not on a job</option>
                {jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}</select>)}
            <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Add a note" className="w-full rounded-lg bg-white px-3 py-2 text-base text-slate-900" />
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => run(() => updatePhotoAction(p.id, { tag, requirementId: reqId || null, caption, ...(jobs.length ? { jobId: job || null } : {}) }), () => setEditing(false))}
                className="rounded-lg bg-violet-600 px-4 py-2 font-semibold">Save</button>
              <button type="button" onClick={() => setEditing(false)} className="rounded-lg px-3 py-2 text-white/80">Cancel</button>
            </div>
          </div>
        )}
        {error && <p className="rounded-lg bg-red-600 px-3 py-1.5 text-sm">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {canChange && !p.video && <button type="button" onClick={() => setMarkup(true)} className={btn}>✎ Mark up</button>}
          {showShare && access !== "view" && (
            <button type="button" disabled={busy} onClick={() => run(() => updatePhotoAction(p.id, { shared: !shared }), () => setShared(!shared))}
              className={`${btn} ${shared ? "!bg-amber-300 text-slate-900" : ""}`}>{shared ? "★ On customer page" : "☆ Show customer"}</button>)}
          {canChange && !editing && <button type="button" onClick={() => setEditing(true)} className={btn}>Edit</button>}
          <a href={`${src(p)}&download=1`} className={btn}>⬇ Save</a>
          {canChange && <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Delete this ${p.video ? "video" : "photo"}?`)) run(() => deletePhotoAction(p.id), onClose); }} className={`${btn} ml-auto !bg-red-600`}>Delete</button>}
        </div>
      </div>
      {markup && <MarkupEditor photoId={p.id} src={src(p)} onClose={(saved) => { setMarkup(false); if (saved) onChanged(); }} />}
    </div>, document.body);
}

function ShareCard({ customerId, share, picked, canEdit }: { customerId: string; share: { token: string; viewedAt: string | null } | null; picked: number; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const link = share && typeof window !== "undefined" ? `${window.location.origin}/p/${share.token}` : "";
  const toggle = async (on: boolean) => {
    setBusy(true); setError("");
    const r = await photoShareAction(customerId, on);
    setBusy(false);
    if (r.error) setError(r.error); else router.refresh();
  };
  const sendIt = async () => {
    const text = `Here are the photos of your project from Ryze Outdoor Creations: ${link}`;
    if (navigator.share) { try { await navigator.share({ title: "Your project photos", text, url: link }); return; } catch { return; } }
    await navigator.clipboard?.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-900">Customer photo page</span>
        <span className="text-slate-500">{picked ? `${picked} picked` : "No photos picked yet"}</span>
        {share?.viewedAt && <span className="text-xs text-green-700">Opened {share.viewedAt}</span>}
      </div>
      <p className="mt-0.5 text-xs text-slate-500">Open a photo and tap ☆ Show customer to put it on their page. Only the photos you pick are shown.</p>
      {canEdit && (share ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={sendIt} disabled={!picked} className="rounded-lg bg-violet-700 px-3 py-2 font-medium text-white disabled:opacity-40">Send link</button>
          <button type="button" onClick={async () => { await navigator.clipboard?.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="rounded-lg border border-slate-300 px-3 py-2 font-medium">{copied ? "Copied ✓" : "Copy link"}</button>
          <a href={`/p/${share.token}`} target="_blank" rel="noreferrer" className="rounded-lg px-2 py-2 font-medium text-violet-700">Preview</a>
          <button type="button" onClick={() => toggle(false)} disabled={busy} className="ml-auto rounded-lg px-2 py-2 text-slate-500">Turn off link</button>
        </div>
      ) : <button type="button" onClick={() => toggle(true)} disabled={busy} className="mt-2 rounded-lg border border-slate-300 px-3 py-2 font-medium">Make a link for the customer</button>)}
      {error && <p className="mt-1 text-red-700">{error}</p>}
    </div>
  );
}

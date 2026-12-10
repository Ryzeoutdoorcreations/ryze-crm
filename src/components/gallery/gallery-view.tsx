"use client";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { uploadMedia } from "@/components/job-photo-upload";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { setCoverAction, setJobHiddenAction, setJobStylesAction, setPhotoHiddenAction } from "@/app/(app)/gallery/actions";

type Photo = { id: string; video: boolean; caption: string | null; v: number; hidden?: boolean };
type Job = {
  id: string; number: number; city: string | null; title: string | null; when: string;
  styles: string[]; autoStyles: string[]; manual: boolean; hidden: boolean; coverId: string | null; after: Photo[]; before: Photo[];
  details: Detail[];
};
type Detail = { style: string; group: string; value: string };
/** The detail picked under a style: its group ("Paver color") and value (lower case, so "Slate" and "slate" are one chip). */
type DetailPick = { group: string; value: string };
const hasDetail = (j: Job, style: string, d: DetailPick) => j.details.some((x) => x.style === style && x.group === d.group && x.value.toLowerCase() === d.value);
/** Group order in the second row: the product type first, then colors. */
const GROUP_ORDER = ["Type", "Top", "Color", "Countertop", "Stucco", "Stone"];
type Style = { key: string; label: string };

const src = (p: Photo, thumb = false) => `/api/gallery/${p.id}?v=${p.v}${thumb ? "&thumb=1" : ""}`;
const shown = (list: Photo[], manage: boolean) => (manage ? list : list.filter((p) => !p.hidden));
/** The card photo: the one a manager picked, else the last finished photo (the crew's wide shot is usually last). */
const cover = (j: Job) => j.after.find((p) => p.id === j.coverId) ?? [...j.after].reverse().find((p) => !p.hidden && !p.video) ?? j.after.find((p) => !p.hidden) ?? j.after[0];

/**
 * The Gallery: style chips, a grid of finished jobs, and a full-screen viewer to swipe through a job's photos
 * (and on to the next job), with a before/after slider when the job has before photos. Built for the iPad on a homeowner's table.
 */
export function GalleryView({ jobs: initial, styles, initialStyle, manage, editStyles, openJobs }:
  { jobs: Job[]; styles: Style[]; initialStyle: string; manage: boolean; editStyles: boolean; openJobs: boolean }) {
  const [jobs, setJobs] = useState(initial);
  useEffect(() => setJobs(initial), [initial]);
  const [style, setStyle] = useState(styles.some((s) => s.key === initialStyle) || ["none", "hidden"].includes(initialStyle) ? initialStyle : "");
  const [detail, setDetail] = useState<DetailPick | null>(null);
  const [open, setOpen] = useState<{ job: number; photo: number } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  const pick = (k: string) => {
    const next = style === k ? "" : k;
    setStyle(next);
    setDetail(null);
    const u = new URL(window.location.href);
    if (next) u.searchParams.set("style", next); else u.searchParams.delete("style");
    window.history.replaceState(null, "", u);
  };
  const visible = jobs.filter((j) => !j.hidden && shown(j.after, false).length);
  const list = useMemo(() => {
    if (style === "hidden") return jobs.filter((j) => j.hidden);
    const base = jobs.filter((j) => !j.hidden && shown(j.after, manage).length);
    if (style === "none") return base.filter((j) => !j.styles.length);
    const inStyle = style ? base.filter((j) => j.styles.includes(style)) : base;
    return style && detail ? inStyle.filter((j) => hasDetail(j, style, detail)) : inStyle;
  }, [jobs, style, manage, detail]);
  /** The second row under a style: each detail group with its values and how many projects have each. */
  const groups = useMemo(() => {
    if (!style || style === "none" || style === "hidden") return [];
    const m = new Map<string, Map<string, { label: string; n: number }>>();
    for (const j of jobs) {
      if (j.hidden || !shown(j.after, manage).length || !j.styles.includes(style)) continue;
      for (const d of j.details) {
        if (d.style !== style) continue;
        const g = m.get(d.group) ?? new Map<string, { label: string; n: number }>();
        const k = d.value.toLowerCase(), cur = g.get(k);
        g.set(k, { label: cur?.label ?? d.value, n: (cur?.n ?? 0) + 1 });
        m.set(d.group, g);
      }
    }
    const rank = (g: string) => (GROUP_ORDER.indexOf(g) + 1 || 50);
    return [...m.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
      .map(([group, vals]) => ({ group, values: [...vals.entries()].map(([value, v]) => ({ value, ...v })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)) }));
  }, [jobs, style, manage]);
  const count = (k: string) => visible.filter((j) => j.styles.includes(k)).length;
  const label = (k: string) => styles.find((s) => s.key === k)?.label ?? k;

  /** Changes the job here right away, then saves it. */
  const change = (id: string, patch: Partial<Job>, save: () => Promise<unknown>) => {
    const before = jobs;
    setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)));
    setError(null);
    start(async () => { try { await save(); } catch (e) { setJobs(before); setError(e instanceof Error ? e.message : "Couldn't save that."); } });
  };
  const hidePhoto = (job: Job, p: Photo, hidden: boolean) => change(job.id,
    { after: job.after.map((x) => (x.id === p.id ? { ...x, hidden } : x)), before: job.before.map((x) => (x.id === p.id ? { ...x, hidden } : x)) },
    () => setPhotoHiddenAction(p.id, hidden));

  const chip = (on: boolean) => `shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition active:scale-[0.97] ${on ? "border-violet-700 bg-violet-700 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-violet-300"}`;
  const editJob = jobs.find((j) => j.id === editing);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-slate-900">Gallery</h1>
          <p className="text-sm text-slate-500">{visible.length} finished {visible.length === 1 ? "project" : "projects"}. Tap one to show it full screen.</p>
        </div>
        {editStyles && <Link href="/settings/gallery" className="rounded-lg px-3 py-2 text-sm font-medium text-violet-700 hover:bg-violet-50">Edit styles</Link>}
        {list.length > 0 && <button type="button" onClick={() => setOpen({ job: 0, photo: 0 })} className="rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white active:scale-[0.98]">▶ Show all</button>}
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        <button type="button" onClick={() => pick("")} className={chip(!style)}>All <span className="opacity-70">{visible.length}</span></button>
        {styles.map((s) => <button key={s.key} type="button" onClick={() => pick(s.key)} className={chip(style === s.key)}>{s.label} <span className="opacity-70">{count(s.key)}</span></button>)}
        {manage && <button type="button" onClick={() => pick("none")} className={chip(style === "none")}>No style <span className="opacity-70">{visible.filter((j) => !j.styles.length).length}</span></button>}
        {manage && jobs.some((j) => j.hidden) && <button type="button" onClick={() => pick("hidden")} className={chip(style === "hidden")}>Hidden <span className="opacity-70">{jobs.filter((j) => j.hidden).length}</span></button>}
      </div>

      {groups.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          {groups.map((g) => (
            <div key={g.group} className="flex items-center gap-2">
              <span className="w-24 shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500">{g.group}</span>
              <div className="-mr-3 flex min-w-0 flex-1 gap-2 overflow-x-auto pr-3 pb-0.5 [scrollbar-width:none] md:flex-wrap">
                {g.values.map((v) => {
                  const on = detail?.group === g.group && detail.value === v.value;
                  return <button key={v.value} type="button" onClick={() => setDetail(on ? null : { group: g.group, value: v.value })}
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition active:scale-[0.97] ${on ? "border-violet-700 bg-violet-100 font-semibold text-violet-800" : "border-slate-200 bg-slate-50 text-slate-700 hover:border-violet-300"}`}>
                    {v.label} <span className="opacity-60">{v.n}</span></button>;
                })}
              </div>
            </div>))}
        </div>
      )}

      {error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}

      {list.length ? (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((j, i) => {
            const c = cover(j), photos = shown(j.after, manage).length;
            return (
              <li key={j.id} className="group relative overflow-hidden rounded-2xl bg-slate-900 shadow-sm">
                <button type="button" onClick={() => setOpen({ job: i, photo: Math.max(0, shown(j.after, manage).indexOf(c)) })} className="block w-full text-left">
                  <div className="relative aspect-[4/3] w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {c && <img src={src(c, c.video)} alt={`${j.styles.map(label).join(", ") || "Project"}${j.city ? ` in ${j.city}` : ""}`} loading={i < 6 ? "eager" : "lazy"} className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
                    <div className="absolute left-3 top-3 flex gap-1.5">
                      {j.before.some((p) => manage || !p.hidden) && <span className="rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">Before &amp; after</span>}
                      {j.hidden && <span className="rounded-full bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white">Hidden</span>}
                    </div>
                    <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                      <p className="text-lg font-semibold leading-tight">{j.city ?? "Arizona"}</p>
                      <p className="text-sm text-white/80">{j.when} · {photos} {photos === 1 ? "photo" : "photos"}</p>
                      {style && j.details.some((d) => d.style === style) && <p className="mt-0.5 truncate text-sm text-white/90">{[...new Set(j.details.filter((d) => d.style === style).map((d) => d.value))].join(" · ")}</p>}
                      {j.styles.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{j.styles.map((k) => <span key={k} className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium backdrop-blur">{label(k)}</span>)}</div>}
                    </div>
                  </div>
                </button>
                {manage && <button type="button" onClick={() => setEditing(j.id)} aria-label="Edit this project's gallery card"
                  className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-black/55 text-lg text-white backdrop-blur">⋯</button>}
              </li>);
          })}
        </ul>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-3xl" aria-hidden>🖼️</p>
          <p className="mt-2 font-medium text-slate-900">{style === "hidden" ? "No hidden projects" : detail ? "No projects with that pick" : style ? `No ${style === "none" ? "untagged" : label(style)} projects yet` : "No finished projects yet"}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">A project shows here once the crew adds its After photos. Photos are added on the job or the customer&apos;s Photos tab.</p>
        </div>
      )}

      {open && list[open.job] && createPortal(
        <Viewer list={list} at={open} onMove={setOpen} onClose={() => setOpen(null)} label={label} manage={manage}
          onCover={(j, p) => change(j.id, { coverId: p.id }, () => setCoverAction(j.id, p.id))} onHide={hidePhoto} />, document.body,
      )}

      {editJob && createPortal(
        <EditSheet job={editJob} styles={styles} openJobs={openJobs} onClose={() => setEditing(null)}
          onStyles={(keys) => change(editJob.id, keys ? { styles: keys, manual: true } : { styles: editJob.autoStyles, manual: false }, () => setJobStylesAction(editJob.id, keys))}
          onHidden={(hidden) => change(editJob.id, { hidden }, () => setJobHiddenAction(editJob.id, hidden))} />, document.body,
      )}
    </div>
  );
}

// ───────────── Full-screen viewer ─────────────

function Viewer({ list, at, onMove, onClose, label, manage, onCover, onHide }: {
  list: Job[]; at: { job: number; photo: number }; onMove: (a: { job: number; photo: number }) => void; onClose: () => void;
  label: (k: string) => string; manage: boolean; onCover: (j: Job, p: Photo) => void; onHide: (j: Job, p: Photo, hidden: boolean) => void;
}) {
  const job = list[at.job];
  const photos = shown(job.after, manage), befores = shown(job.before, manage);
  const [compare, setCompare] = useState(false);
  const [beforeAt, setBeforeAt] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const idx = Math.min(at.photo, photos.length - 1);
  const cur = photos[idx];

  // Scroll the swipe track to the photo (thumbnail taps, arrow keys, a new job).
  const scrollTo = useCallback((i: number, smooth = true) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: smooth ? "smooth" : "auto" });
  }, []);
  useEffect(() => { scrollTo(idx, false); setCompare(false); setBeforeAt(0); }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setBeforeAt(befores.length ? idx % befores.length : 0); }, [idx, befores.length]);

  const go = useCallback((dir: 1 | -1) => {
    const n = idx + dir;
    if (n >= 0 && n < photos.length) { onMove({ job: at.job, photo: n }); scrollTo(n); return; }
    const j = at.job + dir;
    if (j < 0 || j >= list.length) return;
    onMove({ job: j, photo: dir === 1 ? 0 : shown(list[j].after, manage).length - 1 });
  }, [idx, photos.length, at.job, list, manage, onMove, scrollTo]);
  const jump = (dir: 1 | -1) => { const j = at.job + dir; if (j >= 0 && j < list.length) onMove({ job: j, photo: 0 }); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (!compare && e.key === "ArrowRight") go(1);
      else if (!compare && e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", key);
    const html = document.documentElement, prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", key); html.style.overflow = prev; };
  }, [go, onClose, compare]);

  // Which photo is showing, as the person swipes.
  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== idx && i >= 0 && i < photos.length) onMove({ job: at.job, photo: i });
  };

  const btn = "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 active:scale-95 disabled:opacity-30";
  const pill = (on = false) => `shrink-0 rounded-full px-4 py-2 text-sm font-medium backdrop-blur transition active:scale-[0.97] ${on ? "bg-white text-slate-900" : "bg-white/15 text-white hover:bg-white/25"}`;

  return (
    <div className="fixed inset-0 z-[60] flex select-none flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label="Project photos">
      <div className="flex items-center gap-3 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold leading-tight">{job.city ?? "Arizona"}{job.styles.length ? <span className="font-normal text-white/70"> · {job.styles.map(label).join(", ")}</span> : null}</p>
          <p className="truncate text-xs text-white/60">{job.when} · Project {at.job + 1} of {list.length}{job.details.length ? ` · ${[...new Set(job.details.map((d) => d.value))].join(", ")}` : ""}</p>
        </div>
        {befores.length > 0 && photos.length > 0 && (
          <button type="button" onClick={() => setCompare((c) => !c)} className={pill(compare)}>{compare ? "Photos" : "Before & after"}</button>
        )}
        <button type="button" onClick={onClose} aria-label="Close" className={btn}>✕</button>
      </div>

      <div className="relative min-h-0 flex-1">
        {compare && cur ? (
          <Compare before={befores[beforeAt]} after={cur.video ? photos.find((p) => !p.video) ?? cur : cur} />
        ) : (
          <div ref={track} onScroll={onScroll} className="flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {photos.map((p, i) => (
              <div key={p.id} className="relative flex h-full w-full shrink-0 snap-center items-center justify-center">
                {Math.abs(i - idx) <= 2 && (p.video
                  ? <video src={src(p)} poster={src(p, true)} controls playsInline preload="metadata" className="max-h-full max-w-full" />
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={src(p)} alt={p.caption ?? "Finished project"} draggable={false} className={`max-h-full max-w-full object-contain ${p.hidden ? "opacity-40" : ""}`} />)}
                {p.hidden && <span className="absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-amber-500 px-3 py-1 text-xs font-semibold">Hidden from the gallery</span>}
              </div>))}
          </div>
        )}
        {!compare && <>
          <button type="button" onClick={() => go(-1)} disabled={idx === 0 && at.job === 0} aria-label="Previous photo" className={`${btn} absolute left-3 top-1/2 hidden -translate-y-1/2 text-2xl md:grid`}>‹</button>
          <button type="button" onClick={() => go(1)} disabled={idx === photos.length - 1 && at.job === list.length - 1} aria-label="Next photo" className={`${btn} absolute right-3 top-1/2 hidden -translate-y-1/2 text-2xl md:grid`}>›</button>
        </>}
      </div>

      <div className="space-y-3 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {compare ? (
          befores.length > 1 && (
            <div className="flex items-center justify-center gap-3 text-sm">
              <button type="button" onClick={() => setBeforeAt((b) => (b - 1 + befores.length) % befores.length)} aria-label="Previous before photo" className={btn}>‹</button>
              <span className="text-white/70">Before photo {beforeAt + 1} of {befores.length}</span>
              <button type="button" onClick={() => setBeforeAt((b) => (b + 1) % befores.length)} aria-label="Next before photo" className={btn}>›</button>
            </div>)
        ) : (
          <div className="flex justify-center">
            <div className="flex max-w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
              {photos.map((p, i) => (
                <button key={p.id} type="button" onClick={() => { onMove({ job: at.job, photo: i }); scrollTo(i); }} aria-label={`Photo ${i + 1}`}
                  className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-lg ring-2 transition ${i === idx ? "ring-white" : "opacity-60 ring-transparent hover:opacity-100"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src(p, true)} alt="" loading="lazy" className="h-full w-full object-cover" />
                  {p.video && <span className="absolute inset-0 grid place-items-center text-xs">▶</span>}
                </button>))}
            </div>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => jump(-1)} disabled={at.job === 0} aria-label="Previous project" className={`${pill()} disabled:opacity-30`}>‹<span className="hidden sm:inline"> Previous project</span></button>
          <div className="flex min-w-0 flex-1 justify-center gap-2">
            {manage && cur && !compare && <>
              <button type="button" onClick={() => onCover(job, cur)} disabled={cur.id === cover(job)?.id && !!job.coverId} className={`${pill(cur.id === job.coverId)} disabled:opacity-100`}>{cur.id === job.coverId ? "★ Cover" : "☆ Make cover"}</button>
              <button type="button" onClick={() => onHide(job, cur, !cur.hidden)} className={pill()}>{cur.hidden ? "Unhide" : "Hide"}<span className="hidden sm:inline"> photo</span></button>
            </>}
            {manage && !compare && <AddPhotos jobId={job.id} dark />}
            {manage && compare && befores[beforeAt] && (
              <button type="button" onClick={() => onHide(job, befores[beforeAt], !befores[beforeAt].hidden)} className={pill()}>{befores[beforeAt].hidden ? "Unhide" : "Hide"}<span className="hidden sm:inline"> this before photo</span></button>
            )}
          </div>
          <button type="button" onClick={() => jump(1)} disabled={at.job === list.length - 1} aria-label="Next project" className={`${pill()} disabled:opacity-30`}><span className="hidden sm:inline">Next project </span>›</button>
        </div>
      </div>
    </div>
  );
}

/** Drag the handle (or tap anywhere) to wipe between the before and after photo. */
function Compare({ before, after }: { before: Photo; after: Photo }) {
  const [pos, setPos] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const move = (x: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r) setPos(Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100)));
  };
  return (
    <div className="flex h-full items-center justify-center p-2">
      <div ref={box} className="relative h-full w-full max-w-6xl touch-none overflow-hidden rounded-xl"
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); move(e.clientX); }}
        onPointerMove={(e) => dragging.current && move(e.clientX)}
        onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src(after)} alt="After" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src(before)} alt="Before" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
        </div>
        <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/60 px-3 py-1 text-sm font-semibold">Before</span>
        <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/60 px-3 py-1 text-sm font-semibold">After</span>
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)]" style={{ left: `${pos}%` }}>
          <span className="absolute top-1/2 left-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-lg font-bold text-slate-900 shadow-lg">⇆</span>
        </div>
      </div>
    </div>
  );
}

// ───────────── Manager: styles and hiding ─────────────

function EditSheet({ job, styles, openJobs, onClose, onStyles, onHidden }: {
  job: Job; styles: Style[]; openJobs: boolean; onClose: () => void; onStyles: (keys: string[] | null) => void; onHidden: (hidden: boolean) => void;
}) {
  const toggle = (k: string) => onStyles(job.styles.includes(k) ? job.styles.filter((x) => x !== k) : styles.map((s) => s.key).filter((x) => x === k || job.styles.includes(x)));
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Gallery card"
        className="w-full max-w-md space-y-4 rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-slate-900">{job.city ?? "Project"} · {job.when}</h2>
            <p className="text-sm text-slate-500">{job.title ?? `Job #${job.number}`}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-600">✕</button>
        </div>
        <div>
          <p className="text-sm font-medium text-slate-900">Product styles</p>
          <p className="text-xs text-slate-500">{job.manual ? "Picked by hand." : "Found on the job's quote."} Tap to change.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {styles.map((s) => {
              const on = job.styles.includes(s.key);
              return <button key={s.key} type="button" onClick={() => toggle(s.key)}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${on ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{on ? "✓ " : ""}{s.label}</button>;
            })}
          </div>
          {job.manual && <button type="button" onClick={() => onStyles(null)} className="mt-2 text-sm font-medium text-violet-700 hover:underline">Go back to the styles on the quote{job.autoStyles.length ? ` (${job.autoStyles.map((k) => styles.find((s) => s.key === k)?.label ?? k).join(", ")})` : ""}</button>}
        </div>
        {job.details.length > 0 && (
          <div>
            <p className="text-sm font-medium text-slate-900">Details</p>
            <p className="text-xs text-slate-500">Found on the signed quote. Used for the second row of filters.</p>
            <p className="mt-1 text-sm text-slate-700">{[...new Set(job.details.map((d) => `${d.group === "Type" ? "" : `${d.group}: `}${d.value}`))].join(" · ")}</p>
          </div>
        )}
        <div className="border-t border-slate-100 pt-4">
          <p className="text-sm font-medium text-slate-900">Photos</p>
          <p className="mb-2 text-xs text-slate-500">{job.after.length} finished {job.after.length === 1 ? "photo" : "photos"}. Added photos are saved on the job as After photos.</p>
          <AddPhotos jobId={job.id} />
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <button type="button" onClick={() => onHidden(!job.hidden)} className={`rounded-lg px-4 py-2 text-sm font-medium ${job.hidden ? "bg-violet-700 text-white" : "border border-slate-300 text-slate-700"}`}>
            {job.hidden ? "Show in the gallery" : "Hide from the gallery"}</button>
          {openJobs && <Link href={`/jobs/${job.id}`} className="ml-auto text-sm font-medium text-violet-700 hover:underline">Open job #{job.number}</Link>}
        </div>
      </div>
    </div>
  );
}

// ───────────── Manager: add photos to a project ─────────────

/**
 * Managers add photos or videos to a project right from the Gallery (David 2026-12-09), e.g. good shots from a phone
 * that never made it onto the job. They're saved on the job as After photos, so they show here and on the job.
 */
function AddPhotos({ jobId, dark = false }: { jobId: string; dark?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const send = async (files: File[]) => {
    if (!files.length) return;
    setError("");
    setStatus(`Uploading 0 of ${files.length}…`);
    const err = await uploadMedia(files, { jobId, tag: "after", gallery: true }, { onProgress: (n, f) => f === undefined && setStatus(`Uploading ${n} of ${files.length}…`) });
    setStatus("");
    if (input.current) input.current.value = "";
    if (err) setError(err);
    router.refresh();
  };
  const cls = dark
    ? "shrink-0 rounded-full bg-white/15 px-4 py-2 text-sm font-medium text-white backdrop-blur transition hover:bg-white/25 active:scale-[0.97] disabled:opacity-50"
    : "rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white active:scale-[0.98] disabled:opacity-50";
  return (
    <>
      <input ref={input} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => send([...(e.target.files ?? [])])} />
      <button type="button" disabled={!!status} onClick={() => input.current?.click()} className={cls}>
        {status || (dark ? <>＋<span className="hidden sm:inline"> Add photos</span></> : "＋ Add photos")}</button>
      {error && <p className={`text-sm ${dark ? "text-red-300" : "mt-2 text-red-700"}`}>{error}</p>}
    </>
  );
}

"use client";
/**
 * New / edit Instagram post (Social calendar). Photos and videos stay on the phone until Save, so they can be made
 * Instagram-ready for the kind of post picked: photos become JPEGs (feed photos trimmed to between 4:5 and 1.91:1),
 * videos go up in 4 MB pieces.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { thumbOf, videoInfo } from "@/components/job-photo-upload";
import { hashtagCount, MAX_CAPTION, MAX_CAROUSEL, MAX_HASHTAGS, MAX_RATIO, MIN_RATIO, POST_TYPES, postProblem, type PostType } from "@/lib/social-rules";

export type FormItem = { key: string; kind: "photo" | "video"; preview: string | null; mediaId?: string; file?: File; galleryId?: string; libraryId?: string; durationS?: number | null; sizeBytes?: number | null };
type LibItem = { id: string; kind: "photo" | "video"; name: string; folder: string; durationS: number | null; sizeBytes: number | null; ready: boolean; v: number; usedAt: string | null };
type GalleryJob = { id: string; label: string; title: string | null; photos: { id: string; video: boolean; v: number }[] };

const MAX_SIDE = 1440;
const input = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base";

/** A photo as Instagram wants it: JPEG, at most 1440px wide; for the feed, trimmed (centered) into 4:5 … 1.91:1. */
async function instagramJpeg(src: Blob, feed: boolean): Promise<{ file: File; thumb: Blob | null; width: number; height: number }> {
  const bmp = await createImageBitmap(src);
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
  if (feed) {
    const r = sw / sh;
    if (r < MIN_RATIO) { const h = Math.round(sw / MIN_RATIO); sy = Math.round((sh - h) / 2); sh = h; }
    else if (r > MAX_RATIO) { const w = Math.round(sh * MAX_RATIO); sx = Math.round((sw - w) / 2); sw = w; }
  }
  const scale = Math.min(1, MAX_SIDE / sw);
  const c = document.createElement("canvas");
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  c.getContext("2d")!.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
  if (!blob) throw new Error("Couldn't prepare that photo.");
  return { file: new File([blob], "photo.jpg", { type: "image/jpeg" }), thumb: await thumbOf(c), width: c.width, height: c.height };
}

async function send(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, init);
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j;
      if (r.status < 500 || attempt >= 2) throw new Error(j.error ?? "Upload failed.");
    } catch (e) {
      if (attempt >= 2 || !(e instanceof TypeError)) throw e;
    }
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
}

async function uploadPhoto(src: Blob, feed: boolean, libraryRef?: string) {
  const p = await instagramJpeg(src, feed);
  const fd = new FormData();
  if (libraryRef) fd.set("libraryRef", libraryRef);
  fd.set("photo", p.file);
  if (p.thumb) fd.set("thumb", new File([p.thumb], "thumb.jpg", { type: "image/jpeg" }));
  fd.set("width", String(p.width)); fd.set("height", String(p.height));
  return String((await send("/api/social/media", { method: "POST", body: fd })).id);
}

async function uploadVideo(file: File, onProgress: (f: number) => void) {
  const { thumb, duration } = await videoInfo(file);
  const fd = new FormData();
  fd.set("kind", "video"); fd.set("mime", file.type || "video/mp4"); fd.set("size", String(file.size));
  if (duration) fd.set("duration", String(duration));
  if (thumb) fd.set("thumb", new File([thumb], "thumb.jpg", { type: "image/jpeg" }));
  const start = await send("/api/social/media", { method: "POST", body: fd });
  const id = String(start.id), chunk = Number(start.chunk);
  const pieces = Math.ceil(file.size / chunk);
  for (let i = 0; i < pieces; i++) {
    await send(`/api/social/media/${id}/chunk?i=${i}`, { method: "POST", body: file.slice(i * chunk, (i + 1) * chunk) });
    onProgress((i + 1) / pieces);
  }
  await send(`/api/social/media/${id}/finish`, { method: "POST" });
  return id;
}

export function SocialPostForm({ post, defaultDay, defaultTime, connected, canGallery, initialItems }: {
  post?: { id: string; type: PostType; caption: string; day: string; time: string; status: string; items: FormItem[] };
  defaultDay: string; defaultTime: string; connected: boolean; canGallery: boolean; initialItems?: FormItem[];
}) {
  const router = useRouter();
  const [type, setType] = useState<PostType>(post?.type ?? (initialItems?.length === 1 && initialItems[0].kind === "video" ? "reel" : "feed"));
  const [caption, setCaption] = useState(post?.caption ?? "");
  const [day, setDay] = useState(post?.day ?? defaultDay);
  const [time, setTime] = useState(post?.time ?? defaultTime);
  const [items, setItems] = useState<FormItem[]>(post?.items ?? initialItems ?? []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [gallery, setGallery] = useState<GalleryJob[] | null | "open">(null);
  const [lib, setLib] = useState<{ items: LibItem[]; folders: string[] } | null | "open">(null);
  const [libFolder, setLibFolder] = useState<string | null>(null);
  const [libUsed, setLibUsed] = useState(false);
  /** Watch / look at a Library or Gallery file before adding it (David 2026-12-06: videos aren't titled). */
  const [peek, setPeek] = useState<{ kind: "photo" | "video"; src: string; poster: string; name: string; picked: boolean; add: () => void } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const problem = useMemo(() => postProblem(type, caption, items.map((i) => ({ kind: i.kind, durationS: i.durationS, sizeBytes: i.sizeBytes }))), [type, caption, items]);
  const tags = hashtagCount(caption);
  const maxItems = type === "feed" ? MAX_CAROUSEL : 1;

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const add: FormItem[] = [];
    for (const f of [...files]) {
      const video = f.type.startsWith("video/");
      if (!video && !f.type.startsWith("image/") && !/\.(heic|heif|jpe?g|png)$/i.test(f.name)) continue;
      let preview: string | null = null, durationS: number | null = null;
      if (video) {
        const info = await videoInfo(f);
        durationS = info.duration;
        if (info.thumb) { preview = URL.createObjectURL(info.thumb); urls.current.push(preview); }
      } else { preview = URL.createObjectURL(f); urls.current.push(preview); }
      add.push({ key: `${Date.now()}-${Math.random()}`, kind: video ? "video" : "photo", preview, file: f, durationS, sizeBytes: f.size });
    }
    setItems((cur) => {
      const next = [...cur, ...add];
      // One video picked on an empty form: they probably want a Reel.
      if (!cur.length && add.length === 1 && add[0].kind === "video" && type === "feed") setType("reel");
      return next;
    });
    if (fileRef.current) fileRef.current.value = "";
  }

  async function openGallery() {
    setGallery("open");
    try {
      const r = await fetch("/api/social/gallery");
      const j = await r.json();
      setGallery(j.jobs ?? []);
    } catch { setGallery([]); }
  }

  async function openLibrary() {
    setLib("open");
    try {
      const j = await fetch("/api/social/library").then((r) => r.json());
      setLib({ items: (j.items ?? []).filter((i: LibItem) => i.ready), folders: j.folders ?? [] });
    } catch { setLib({ items: [], folders: [] }); }
  }

  function pickLibrary(i: LibItem) {
    setItems((cur) => {
      if (!cur.length && i.kind === "video" && type === "feed") setType("reel");
      return [...cur, { key: `l-${i.id}-${Date.now()}`, kind: i.kind, preview: `/api/social/media/${i.id}?thumb=1&v=${i.v}`, libraryId: i.id, durationS: i.durationS, sizeBytes: i.sizeBytes }];
    });
  }

  function pickGallery(p: { id: string; video: boolean; v: number }) {
    setItems((cur) => [...cur, { key: `g-${p.id}-${Date.now()}`, kind: p.video ? "video" : "photo", preview: `/api/gallery/${p.id}?v=${p.v}&thumb=1`, galleryId: p.id }]);
  }

  const move = (i: number, by: number) => setItems((cur) => {
    const j = i + by;
    if (j < 0 || j >= cur.length) return cur;
    const next = [...cur]; [next[i], next[j]] = [next[j], next[i]]; return next;
  });

  async function save(mode: "schedule" | "draft" | "now") {
    setError("");
    if (mode !== "draft" && problem) { setError(problem); return; }
    if (mode === "draft" && !items.length && !caption.trim()) { setError("Add a photo, video or caption first."); return; }
    try {
      const ids: string[] = [];
      const done = new Map<string, string>();
      for (const [n, it] of items.entries()) {
        const label = items.length > 1 ? ` ${n + 1} of ${items.length}` : "";
        if (it.mediaId) { ids.push(it.mediaId); continue; }
        let id: string;
        if (it.libraryId && it.kind === "video") {
          setBusy(`Adding video${label}…`);
          const r = await send("/api/social/media/from-library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: it.libraryId }) });
          id = String(r.id);
        } else if (it.libraryId) {
          setBusy(`Preparing photo${label}…`);
          const b = await fetch(`/api/social/media/${it.libraryId}`).then((r) => { if (!r.ok) throw new Error("Couldn't load that Library photo."); return r.blob(); });
          id = await uploadPhoto(b, type === "feed", it.libraryId);
        } else if (it.galleryId && it.kind === "video") {
          setBusy(`Adding video${label}…`);
          const r = await send("/api/social/media/from-photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photoId: it.galleryId }) });
          id = String(r.id);
        } else if (it.galleryId) {
          setBusy(`Preparing photo${label}…`);
          const b = await fetch(`/api/gallery/${it.galleryId}`).then((r) => { if (!r.ok) throw new Error("Couldn't load that Gallery photo."); return r.blob(); });
          id = await uploadPhoto(b, type === "feed");
        } else if (it.kind === "video") {
          setBusy(`Uploading video${label}…`);
          id = await uploadVideo(it.file!, (f) => setBusy(`Uploading video${label}… ${Math.round(f * 100)}%`));
        } else {
          setBusy(`Uploading photo${label}…`);
          id = await uploadPhoto(it.file!, type === "feed");
        }
        done.set(it.key, id);
        ids.push(id);
      }
      // Uploaded once: a second Save (after an error) doesn't send them again.
      if (done.size) setItems((cur) => cur.map((x) => (done.has(x.key) ? { ...x, mediaId: done.get(x.key), file: undefined, galleryId: undefined, libraryId: undefined } : x)));
      setBusy("Saving…");
      const now = new Date(Date.now() - 7 * 3_600_000).toISOString();
      const body = { type, caption, draft: mode === "draft", mediaIds: ids,
        ...(mode === "now" ? { day: now.slice(0, 10), time: now.slice(11, 16) } : { day, time }) };
      const r = await send(post ? `/api/social/posts/${post.id}` : "/api/social/posts", { method: post ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const id = String(r.id);
      if (mode === "now") {
        setBusy("Posting to Instagram…");
        const p = await fetch(`/api/social/posts/${id}/publish`, { method: "POST" }).then((x) => x.json()).catch(() => ({}));
        router.push(`/social/${id}?${new URLSearchParams(p.status === "published" ? { ok: "Posted to Instagram." } : p.error ? {} : { ok: "Instagram is still processing it. It will show as Posted in a few minutes." })}`);
      } else {
        router.push(`/social?${new URLSearchParams({ d: day, ok: mode === "draft" ? "Draft saved." : "Scheduled. RyzeOS will post it at that time." })}`);
      }
      router.refresh();
    } catch (e) {
      setError((e as Error).message || "Something went wrong. Try again.");
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {(Object.keys(POST_TYPES) as PostType[]).map((t) => (
          <button key={t} type="button" onClick={() => setType(t)} disabled={!!busy}
            className={`rounded-lg py-2 text-sm font-semibold ${type === t ? "bg-white text-violet-800 shadow-sm" : "text-slate-600"}`}>
            {POST_TYPES[t]}
          </button>))}
      </div>
      <p className="-mt-2 text-xs text-slate-500">
        {type === "feed" ? "One photo, or up to 10 photos and videos as a swipe-through post. Photos are trimmed to fit the feed if they're very tall or wide."
          : type === "reel" ? "One video, 3 seconds to 15 minutes. Shows in Reels and on the grid."
          : "One photo or a video up to 60 seconds. Disappears after 24 hours. Stories don't show a caption."}
      </p>

      <section className="space-y-2">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {items.map((it, i) => (
            <div key={it.key} className="relative h-28 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-200">
              {it.preview
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={it.preview} alt="" className="h-full w-full object-cover" />
                : <span className="flex h-full items-center justify-center text-2xl">{it.kind === "video" ? "🎬" : "🖼️"}</span>}
              {it.kind === "video" && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[11px] text-white">▶ {it.durationS ? `${Math.round(it.durationS)}s` : ""}</span>}
              {items.length > 1 && <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-[11px] font-semibold text-white">{i + 1}</span>}
              <button type="button" aria-label="Remove" disabled={!!busy} onClick={() => setItems((cur) => cur.filter((x) => x.key !== it.key))}
                className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-sm text-white">✕</button>
              {items.length > 1 && (
                <span className="absolute bottom-1 right-1 flex gap-1">
                  {i > 0 && <button type="button" aria-label="Move earlier" disabled={!!busy} onClick={() => move(i, -1)} className="h-7 w-7 rounded-full bg-black/60 text-white">‹</button>}
                  {i < items.length - 1 && <button type="button" aria-label="Move later" disabled={!!busy} onClick={() => move(i, 1)} className="h-7 w-7 rounded-full bg-black/60 text-white">›</button>}
                </span>)}
            </div>))}
          {items.length < maxItems && (
            <button type="button" disabled={!!busy} onClick={() => fileRef.current?.click()}
              className="flex h-28 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-slate-600">
              <span className="text-2xl">＋</span><span className="text-xs font-medium">Photo / video</span>
            </button>)}
          {items.length < maxItems && (
            <button type="button" disabled={!!busy} onClick={openLibrary}
              className="flex h-28 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-slate-600">
              <span className="text-2xl">📁</span><span className="text-xs font-medium">From Library</span>
            </button>)}
          {items.length < maxItems && canGallery && (
            <button type="button" disabled={!!busy} onClick={openGallery}
              className="flex h-28 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-slate-600">
              <span className="text-2xl">🖼️</span><span className="text-xs font-medium">From Gallery</span>
            </button>)}
        </div>
        <input ref={fileRef} type="file" accept="image/*,video/*" multiple={type === "feed"} className="hidden" onChange={(e) => addFiles(e.target.files)} />
        {items.length > maxItems && <p className="text-sm text-amber-700">A {POST_TYPES[type]} has {maxItems === 1 ? "one photo or video" : `up to ${maxItems}`}. Remove {items.length - maxItems}.</p>}
      </section>

      <label className="block">
        <span className="mb-1 flex justify-between text-sm font-medium text-slate-700">
          <span>Caption</span>
          <span className={`text-xs font-normal ${caption.length > MAX_CAPTION || tags > MAX_HASHTAGS ? "text-red-600" : "text-slate-500"}`}>{caption.length}/{MAX_CAPTION} · {tags}/{MAX_HASHTAGS} #</span>
        </span>
        <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={6} disabled={!!busy || type === "story"}
          placeholder={type === "story" ? "Stories don't have captions." : "Write the caption. Add #hashtags and @mentions here."} className={`${input} disabled:bg-slate-50`} />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-slate-700">Day
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} disabled={!!busy} className={`${input} mt-1`} />
        </label>
        <label className="block text-sm font-medium text-slate-700">Time (Arizona)
          <input type="time" value={time} step={300} onChange={(e) => setTime(e.target.value)} disabled={!!busy} className={`${input} mt-1`} />
        </label>
      </div>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}
      {busy && <p className="rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium text-violet-800">{busy} Keep this screen open.</p>}
      {!connected && <p className="text-xs text-amber-700">Instagram isn&apos;t connected yet. Scheduled posts wait until it is.</p>}

      <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
        <button type="button" disabled={!!busy} onClick={() => save("schedule")} className="rounded-xl bg-violet-700 px-6 py-3 text-base font-semibold text-white disabled:opacity-60">Schedule</button>
        {connected && <button type="button" disabled={!!busy} onClick={() => save("now")} className="rounded-xl border border-violet-300 bg-white px-6 py-3 text-base font-semibold text-violet-800 disabled:opacity-60">Post now</button>}
        <button type="button" disabled={!!busy} onClick={() => save("draft")} className="rounded-xl px-6 py-3 text-base font-medium text-slate-600 disabled:opacity-60">Save draft</button>
      </div>

      {lib !== null && (
        <div className="fixed inset-0 z-[60] flex items-end bg-slate-900/55 sm:items-center sm:justify-center" onClick={() => setLib(null)}>
          <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="sticky -top-4 z-10 -mx-4 -mt-4 mb-3 space-y-2 bg-white px-4 pb-2 pt-4">
              <div className="flex items-center justify-between">
                <div><h2 className="font-semibold text-slate-900">From the Library</h2><p className="text-xs text-slate-500">Tap one to watch it, then Add to post.</p></div>
                <button type="button" onClick={() => setLib(null)} className="rounded-lg bg-violet-700 px-4 py-1.5 text-sm font-semibold text-white">Done</button>
              </div>
              {lib !== "open" && lib.folders.length > 0 && (
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1">
                  {[null, ...lib.folders].map((f) => (
                    <button key={f ?? "__all"} type="button" onClick={() => setLibFolder(f)}
                      className={`shrink-0 rounded-full px-3 py-1 text-sm font-medium ${libFolder === f ? "bg-violet-700 text-white" : "bg-slate-100 text-slate-700"}`}>{f === null ? "All" : `📁 ${f}`}</button>))}
                </div>)}
              {lib !== "open" && (
                <div className="flex w-fit rounded-xl bg-slate-100 p-1 text-sm">
                  {[false, true].map((u) => (
                    <button key={String(u)} type="button" onClick={() => setLibUsed(u)}
                      className={`rounded-lg px-3 py-1 font-medium ${libUsed === u ? "bg-white text-violet-800 shadow-sm" : "text-slate-600"}`}>
                      {u ? `Used (${lib.items.filter((i) => i.usedAt).length})` : `New (${lib.items.filter((i) => !i.usedAt).length})`}</button>))}
                </div>)}
            </div>
            {lib === "open" ? <p className="text-sm text-slate-500">Loading…</p>
              : !lib.items.length ? <p className="text-sm text-slate-500">The Library is empty. Add videos and photos on Social › 📁 Library.</p>
              : (
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {lib.items.filter((i) => (libFolder === null || i.folder === libFolder) && !!i.usedAt === libUsed).map((i) => {
                    const picked = items.some((x) => x.libraryId === i.id);
                    return (
                      <button key={i.id} type="button" onClick={() => setPeek({ kind: i.kind, src: `/api/social/media/${i.id}?v=${i.v}`, poster: `/api/social/media/${i.id}?thumb=1&v=${i.v}`, name: i.name, picked, add: () => pickLibrary(i) })} className="text-left">
                        <span className={`relative block aspect-square overflow-hidden rounded-lg bg-slate-100 ${picked ? "ring-4 ring-violet-600" : ""}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/social/media/${i.id}?thumb=1&v=${i.v}`} alt="" loading="lazy" className="h-full w-full object-cover" />
                          {i.kind === "video" && <span className="absolute bottom-0.5 left-0.5 rounded bg-black/60 px-1 text-[10px] text-white">▶ {i.durationS ? `${Math.round(i.durationS)}s` : ""}</span>}
                          {picked && <span className="absolute right-0.5 top-0.5 rounded-full bg-violet-700 px-1.5 text-[10px] font-bold text-white">✓</span>}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-slate-600">{i.name}</span>
                      </button>);
                  })}
                </div>)}
          </div>
        </div>)}

      {gallery !== null && (
        <div className="fixed inset-0 z-[60] flex items-end bg-slate-900/55 sm:items-center sm:justify-center" onClick={() => setGallery(null)}>
          <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="sticky -top-4 z-10 -mx-4 -mt-4 mb-3 flex items-center justify-between bg-white px-4 pb-2 pt-4">
              <h2 className="font-semibold text-slate-900">From the Gallery</h2>
              <button type="button" onClick={() => setGallery(null)} className="rounded-lg bg-violet-700 px-4 py-1.5 text-sm font-semibold text-white">Done</button>
            </div>
            {gallery === "open" ? <p className="text-sm text-slate-500">Loading…</p>
              : !gallery.length ? <p className="text-sm text-slate-500">No finished jobs with photos yet.</p>
              : gallery.map((j) => (
                <section key={j.id} className="mb-4">
                  <p className="mb-1 text-sm font-medium text-slate-800">{j.label}{j.title ? <span className="font-normal text-slate-500"> · {j.title}</span> : null}</p>
                  <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
                    {j.photos.map((p) => {
                      const picked = items.some((i) => i.galleryId === p.id);
                      return (
                        <button key={p.id} type="button" onClick={() => setPeek({ kind: p.video ? "video" : "photo", src: `/api/gallery/${p.id}?v=${p.v}`, poster: `/api/gallery/${p.id}?v=${p.v}&thumb=1`, name: j.label, picked, add: () => pickGallery(p) })}
                          className={`relative aspect-square overflow-hidden rounded-lg bg-slate-100 ${picked ? "ring-4 ring-violet-600" : ""} disabled:opacity-60`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/gallery/${p.id}?v=${p.v}&thumb=1`} alt="" loading="lazy" className="h-full w-full object-cover" />
                          {p.video && <span className="absolute bottom-0.5 left-0.5 rounded bg-black/60 px-1 text-[10px] text-white">▶</span>}
                          {picked && <span className="absolute right-0.5 top-0.5 rounded-full bg-violet-700 px-1.5 text-[10px] font-bold text-white">✓</span>}
                        </button>);
                    })}
                  </div>
                </section>))}
          </div>
        </div>)}
      {peek && (
        <div className="fixed inset-0 z-[70] flex flex-col bg-black/90 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))]" onClick={() => setPeek(null)}>
          <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 pb-2" onClick={(e) => e.stopPropagation()}>
            <p className="min-w-0 truncate text-sm font-medium text-white">{peek.name}</p>
            <button type="button" onClick={() => setPeek(null)} className="shrink-0 rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium text-white">‹ Back</button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center" onClick={(e) => e.stopPropagation()}>
            {peek.kind === "video"
              ? <video key={peek.src} src={peek.src} poster={peek.poster} controls autoPlay playsInline className="max-h-full max-w-full rounded-lg" />
              // eslint-disable-next-line @next/next/no-img-element
              : <img src={peek.src} alt="" className="max-h-full max-w-full rounded-lg object-contain" />}
          </div>
          <div className="mx-auto w-full max-w-3xl pt-3" onClick={(e) => e.stopPropagation()}>
            {peek.picked ? <p className="rounded-xl bg-white/15 px-4 py-3 text-center text-base font-semibold text-white">✓ Already on this post</p>
              : items.length >= maxItems ? <p className="rounded-xl bg-white/15 px-4 py-3 text-center text-sm text-white">This {POST_TYPES[type]} is full. Remove one to add this.</p>
              : <button type="button" onClick={() => { peek.add(); setPeek(null); }} className="w-full rounded-xl bg-violet-600 px-4 py-3 text-base font-semibold text-white">＋ Add to post</button>}
          </div>
        </div>)}
    </div>
  );
}

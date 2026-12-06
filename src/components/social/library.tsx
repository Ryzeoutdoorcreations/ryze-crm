"use client";
/**
 * Social Library (David, 2026-12-06): drag and drop (or pick) videos and photos to keep them ready for posts, in
 * folders, like a Google Drive folder. Videos go up in 4 MB pieces; photos are saved as JPEGs (longest side 2160px,
 * never cropped here: a post crops its own copy).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { thumbOf, videoInfo } from "@/components/job-photo-upload";
import type { LibraryItem } from "@/lib/social-library";

const MAX_VIDEO = 300 * 1024 * 1024;
const PHOTO_SIDE = 2160;
type Upload = { key: string; name: string; progress: number; error?: string; done?: boolean };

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

const baseName = (n: string) => n.replace(/\.[a-z0-9]{2,5}$/i, "").slice(0, 120) || "Untitled";
const isVideo = (f: File) => f.type.startsWith("video/") || /\.(mov|mp4|m4v)$/i.test(f.name);
const isPhoto = (f: File) => f.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name);

async function uploadOne(f: File, folder: string, onProgress: (p: number) => void) {
  const fd = new FormData();
  fd.set("library", "1"); fd.set("folder", folder); fd.set("name", baseName(f.name));
  if (isVideo(f)) {
    if (f.size > MAX_VIDEO) throw new Error("Bigger than 300 MB (Instagram's limit). Trim it or export it smaller.");
    const { thumb, duration } = await videoInfo(f);
    fd.set("kind", "video"); fd.set("mime", f.type || "video/mp4"); fd.set("size", String(f.size));
    if (duration) fd.set("duration", String(duration));
    if (thumb) fd.set("thumb", new File([thumb], "thumb.jpg", { type: "image/jpeg" }));
    const start = await send("/api/social/media", { method: "POST", body: fd });
    const id = String(start.id), chunk = Number(start.chunk), pieces = Math.ceil(f.size / chunk);
    for (let i = 0; i < pieces; i++) {
      await send(`/api/social/media/${id}/chunk?i=${i}`, { method: "POST", body: f.slice(i * chunk, (i + 1) * chunk) });
      onProgress((i + 1) / pieces);
    }
    await send(`/api/social/media/${id}/finish`, { method: "POST" });
    return;
  }
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(f); } catch { throw new Error("This browser can't open that photo type. Save it as JPEG or try from your iPhone."); }
  const scale = Math.min(1, PHOTO_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.88));
  if (!blob) throw new Error("Couldn't prepare that photo.");
  const thumb = await thumbOf(c);
  fd.set("photo", new File([blob], "photo.jpg", { type: "image/jpeg" }));
  if (thumb) fd.set("thumb", new File([thumb], "thumb.jpg", { type: "image/jpeg" }));
  fd.set("width", String(c.width)); fd.set("height", String(c.height));
  await send("/api/social/media", { method: "POST", body: fd });
  onProgress(1);
}

const size = (b: number | null) => (!b ? "" : b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
const mmss = (s: number | null) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

export function SocialLibrary({ items, folders: savedFolders, canEdit }: { items: LibraryItem[]; folders: string[]; canEdit: boolean }) {
  const router = useRouter();
  /** null = everything, "" = files not in a folder */
  const [folder, setFolder] = useState<string | null>(null);
  const [extraFolders, setExtraFolders] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "video" | "photo">("all");
  /** New = not posted yet; Used = went out on Instagram (or marked by hand). */
  const [used, setUsed] = useState(false);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [open, setOpen] = useState<LibraryItem | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const depth = useRef(0);

  const folders = useMemo(() => [...new Set([...savedFolders, ...extraFolders])].sort((a, b) => a.localeCompare(b)), [savedFolders, extraFolders]);
  const tabItems = useMemo(() => items.filter((i) => !!i.usedAt === used), [items, used]);
  const shown = useMemo(() => tabItems.filter((i) => (folder === null || i.folder === folder) && (kind === "all" || i.kind === kind)
    && (!q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()))), [tabItems, folder, kind, q]);
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const i of tabItems) m.set(i.folder, (m.get(i.folder) ?? 0) + 1); return m; }, [tabItems]);
  const usedCount = useMemo(() => items.filter((i) => i.usedAt).length, [items]);
  const uploading = uploads.some((u) => !u.done && !u.error);

  const addFiles = useCallback((list: FileList | File[] | null) => {
    if (!canEdit || !list) return;
    const files = [...list].filter((f) => isVideo(f) || isPhoto(f));
    if (!files.length) { setMsg({ error: "Only videos and photos can go in the Library." }); return; }
    setMsg(null);
    const into = folder ?? "";
    for (const f of files) {
      const key = `${Date.now()}-${Math.random()}`;
      setUploads((cur) => [...cur, { key, name: f.name, progress: 0 }]);
      // One at a time, so a phone on a weak signal isn't sending ten videos at once.
      queue.current = queue.current.then(async () => {
        try {
          await uploadOne(f, into, (p) => setUploads((cur) => cur.map((u) => (u.key === key ? { ...u, progress: p } : u))));
          setUploads((cur) => cur.map((u) => (u.key === key ? { ...u, progress: 1, done: true } : u)));
          router.refresh();
        } catch (e) {
          setUploads((cur) => cur.map((u) => (u.key === key ? { ...u, error: (e as Error).message || "Upload failed." } : u)));
        }
      });
    }
    if (fileRef.current) fileRef.current.value = "";
  }, [canEdit, folder, router]);

  // Drag files anywhere on the page (computer / iPad with a mouse or Files app split view).
  useEffect(() => {
    if (!canEdit) return;
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current++; setDragging(true); };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setDragging(false); };
    const drop = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current = 0; setDragging(false); addFiles(e.dataTransfer?.files ?? null); };
    window.addEventListener("dragenter", enter); window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragover", over); window.removeEventListener("dragleave", leave); window.removeEventListener("drop", drop); };
  }, [canEdit, addFiles]);

  // Warn before leaving mid-upload.
  useEffect(() => {
    if (!uploading) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [uploading]);

  async function call(url: string, method: string, body: unknown) {
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "Something went wrong.");
    return j;
  }

  async function moveTo(ids: string[], to: string) {
    try { await call("/api/social/library/bulk", "PATCH", { ids, folder: to }); setMsg({ ok: `Moved ${ids.length === 1 ? "it" : `${ids.length} files`} to ${to || "No folder"}.` }); setPicked(new Set()); setSelecting(false); router.refresh(); }
    catch (e) { setMsg({ error: (e as Error).message }); }
  }
  async function markUsed(ids: string[], to: boolean) {
    try { await call("/api/social/library/bulk", "PATCH", { ids, used: to }); setMsg({ ok: `${ids.length === 1 ? "Moved it" : `Moved ${ids.length} files`} to ${to ? "Used" : "New"}.` }); setPicked(new Set()); setSelecting(false); setOpen(null); router.refresh(); }
    catch (e) { setMsg({ error: (e as Error).message }); }
  }
  async function remove(ids: string[]) {
    try {
      const r = await call("/api/social/library", "DELETE", { ids }) as { deleted: number; kept: string[] };
      setMsg(r.kept.length ? { error: `Deleted ${r.deleted}. Kept ${r.kept.join(", ")}: still on a post that hasn't gone out yet.` } : { ok: `Deleted ${r.deleted === 1 ? "it" : `${r.deleted} files`}.` });
      setPicked(new Set()); setSelecting(false); setOpen(null); router.refresh();
    } catch (e) { setMsg({ error: (e as Error).message }); }
  }

  function makeFolder() {
    const n = (newFolder ?? "").replace(/[/\\]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!n) { setNewFolder(null); return; }
    setExtraFolders((cur) => [...cur, n]); setFolder(n); setNewFolder(null);
  }

  const chip = (active: boolean) => `shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${active ? "bg-violet-700 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`;

  return (
    <div className="space-y-4">
      {canEdit && (
        <button type="button" onClick={() => fileRef.current?.click()}
          className={`flex w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${dragging ? "border-violet-600 bg-violet-50" : "border-slate-300 bg-white"}`}>
          <span className="text-3xl">⬆️</span>
          <span className="text-base font-semibold text-slate-900">Drag videos and photos here</span>
          <span className="text-sm text-slate-600">or tap to choose{folder ? <> · saving to <b>{folder}</b></> : null}</span>
        </button>)}
      <input ref={fileRef} type="file" accept="video/*,image/*" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />

      {uploads.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-900">{uploading ? "Uploading… keep this screen open" : "Uploads done"}</p>
            {!uploading && <button type="button" onClick={() => setUploads([])} className="text-sm font-medium text-violet-700">Clear</button>}
          </div>
          {uploads.map((u) => (
            <div key={u.key} className="text-sm">
              <div className="flex justify-between gap-2"><span className="truncate text-slate-800">{u.name}</span>
                <span className={`shrink-0 ${u.error ? "text-red-700" : u.done ? "text-green-700" : "text-slate-500"}`}>{u.error ? "Failed" : u.done ? "✓ Saved" : `${Math.round(u.progress * 100)}%`}</span></div>
              {u.error ? <p className="text-xs text-red-700">{u.error}</p>
                : <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-violet-600 transition-all" style={{ width: `${Math.max(3, u.progress * 100)}%` }} /></div>}
            </div>))}
        </section>)}

      {msg?.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{msg.ok}</p>}
      {msg?.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{msg.error}</p>}

      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        {[false, true].map((u) => (
          <button key={String(u)} type="button" onClick={() => { setUsed(u); setPicked(new Set()); }}
            className={`rounded-lg py-2 text-sm font-semibold ${used === u ? "bg-white text-violet-800 shadow-sm" : "text-slate-600"}`}>
            {u ? `✓ Used (${usedCount})` : `New (${items.length - usedCount})`}
          </button>))}
      </div>
      {used && <p className="-mt-2 text-xs text-slate-500">Files move here by themselves once a post with them goes out on Instagram. Tap one and press Move back to New to use it again.</p>}

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <button type="button" className={chip(folder === null)} onClick={() => setFolder(null)}>All ({tabItems.length})</button>
        {folders.map((f) => <button key={f} type="button" className={chip(folder === f)} onClick={() => setFolder(f)}>📁 {f} ({counts.get(f) ?? 0})</button>)}
        {(counts.get("") ?? 0) > 0 && folders.length > 0 && <button type="button" className={chip(folder === "")} onClick={() => setFolder("")}>No folder ({counts.get("")})</button>}
        {canEdit && (newFolder === null
          ? <button type="button" className="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium text-violet-700 ring-1 ring-dashed ring-violet-300" onClick={() => setNewFolder("")}>+ New folder</button>
          : <form className="flex shrink-0 gap-1" onSubmit={(e) => { e.preventDefault(); makeFolder(); }}>
              <input autoFocus value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="Folder name" className="w-40 rounded-full border border-slate-300 px-3 py-1.5 text-base sm:text-sm" />
              <button className="rounded-full bg-violet-700 px-3 py-1.5 text-sm font-semibold text-white">Add</button>
            </form>)}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" className="w-full min-w-0 rounded-xl sm:w-auto sm:flex-1 border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm" />
        <div className="flex rounded-xl bg-slate-100 p-1 text-sm">
          {(["all", "video", "photo"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={`rounded-lg px-3 py-1 font-medium ${kind === k ? "bg-white text-violet-800 shadow-sm" : "text-slate-600"}`}>{k === "all" ? "All" : k === "video" ? "Videos" : "Photos"}</button>))}
        </div>
        {canEdit && shown.length > 0 && (
          <button type="button" onClick={() => { setSelecting((v) => !v); setPicked(new Set()); }} className="rounded-xl px-3 py-2 text-sm font-medium text-violet-700 ring-1 ring-violet-200">{selecting ? "Cancel" : "Select"}</button>)}
      </div>

      {selecting && picked.size > 0 && (
        <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-2xl bg-slate-900 px-3 py-2 text-sm text-white shadow-lg">
          <span className="font-semibold">{picked.size} selected</span>
          <select defaultValue="" onChange={(e) => { if (e.target.value !== "") moveTo([...picked], e.target.value === "__none" ? "" : e.target.value); e.target.value = ""; }}
            className="rounded-lg bg-white/15 px-2 py-1 text-sm text-white">
            <option value="" disabled>Move to…</option>
            <option value="__none">No folder</option>
            {folders.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          {picked.size <= 10 && <Link href={`/social/new?lib=${[...picked].join(",")}`} className="rounded-lg bg-violet-600 px-3 py-1 font-semibold">Make a post</Link>}
          <button type="button" onClick={() => markUsed([...picked], !used)} className="rounded-lg bg-white/15 px-3 py-1 font-semibold">{used ? "Move to New" : "Mark used"}</button>
          <details className="confirm-pop ml-auto">
            <summary className="cursor-pointer rounded-lg bg-red-600 px-3 py-1 font-semibold">Delete</summary>
            <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 text-slate-900 shadow-xl">
              <p className="font-semibold">Delete {picked.size} file{picked.size === 1 ? "" : "s"} from the Library?</p>
              <p className="text-sm text-slate-600">Posts already on Instagram aren&apos;t affected.</p>
              <button type="button" onClick={() => remove([...picked])} className="w-full rounded-xl bg-red-600 px-4 py-2.5 font-semibold text-white">Delete</button>
            </div>
          </details>
        </div>)}

      {!items.length || (!tabItems.length && !used) ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">Nothing here yet. {canEdit ? "Drag in videos and photos, or tap the box above." : ""}</p>
      ) : !shown.length ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">{used && !tabItems.length ? "Nothing used yet. Files land here once they're posted." : "No files match."}</p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {shown.map((i) => {
            const sel = picked.has(i.id);
            return (
              <button key={i.id} type="button"
                onClick={() => selecting ? setPicked((cur) => { const n = new Set(cur); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; }) : setOpen(i)}
                className={`group text-left ${sel ? "opacity-90" : ""}`}>
                <div className={`relative aspect-square overflow-hidden rounded-xl bg-slate-200 ${sel ? "ring-4 ring-violet-600" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/social/media/${i.id}?thumb=1&v=${i.v}`} alt="" loading="lazy" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
                  {i.kind === "video" && <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 text-[11px] font-medium text-white">▶ {mmss(i.durationS)}</span>}
                  {i.usedAt && <span className="absolute right-1 top-1 rounded bg-green-600 px-1.5 text-[10px] font-semibold text-white">✓ Used</span>}
                  {!i.ready && <span className="absolute inset-0 flex items-center justify-center bg-white/70 text-xs font-medium text-slate-700">Uploading…</span>}
                  {selecting && <span className={`absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white text-xs font-bold ${sel ? "bg-violet-700 text-white" : "bg-black/30"}`}>{sel ? "✓" : ""}</span>}
                </div>
                <p className="mt-1 truncate text-xs font-medium text-slate-800">{i.name}</p>
                <p className="truncate text-[11px] text-slate-500">{[folder === null && i.folder ? `📁 ${i.folder}` : "", size(i.sizeBytes)].filter(Boolean).join(" · ")}</p>
              </button>);
          })}
        </div>)}

      {open && <Preview item={open} folders={folders} canEdit={canEdit} onClose={() => setOpen(null)} onDelete={() => remove([open.id])} onUsed={(to) => markUsed([open.id], to)}
        onSaved={(m) => { setMsg({ ok: m }); setOpen(null); router.refresh(); }} />}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-violet-700/20 backdrop-blur-[1px]">
          <div className="rounded-2xl bg-white px-8 py-6 text-center shadow-xl">
            <p className="text-3xl">⬆️</p>
            <p className="text-lg font-semibold text-slate-900">Drop to save to the Library</p>
            {folder && <p className="text-sm text-slate-600">into 📁 {folder}</p>}
          </div>
        </div>)}
    </div>
  );
}

function Preview({ item, folders, canEdit, onClose, onDelete, onSaved, onUsed }: {
  item: LibraryItem; folders: string[]; canEdit: boolean; onClose: () => void; onDelete: () => void; onSaved: (msg: string) => void; onUsed: (to: boolean) => void;
}) {
  const [name, setName] = useState(item.name);
  const [folder, setFolder] = useState(item.folder);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const src = `/api/social/media/${item.id}?v=${item.v}`;

  async function save() {
    setBusy(true); setError("");
    const r = await fetch(`/api/social/library/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, folder }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(j.error ?? "Couldn't save."); return; }
    onSaved("Saved.");
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-slate-900/60 sm:items-center sm:justify-center" onClick={onClose}>
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="truncate font-semibold text-slate-900">{item.name}</h2>
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700">Close</button>
        </div>
        <div className="overflow-hidden rounded-xl bg-black">
          {item.kind === "video"
            ? <video src={src} controls playsInline preload="metadata" poster={`/api/social/media/${item.id}?thumb=1&v=${item.v}`} className="mx-auto max-h-[50vh] w-full" />
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={src} alt="" className="mx-auto max-h-[50vh] object-contain" />}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {[item.kind === "video" ? `Video ${mmss(item.durationS)}` : "Photo", item.width && item.height ? `${item.width}×${item.height}` : "", size(item.sizeBytes),
            `added ${new Date(item.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Phoenix" })}`,
            item.usedAt ? `used ${new Date(item.usedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Phoenix" })}` : ""].filter(Boolean).join(" · ")}
        </p>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Link href={`/social/new?lib=${item.id}`} className="rounded-xl bg-violet-700 px-4 py-3 text-center text-base font-semibold text-white">Use in a post</Link>
          {canEdit && (
            <button type="button" onClick={() => onUsed(!item.usedAt)} className="rounded-xl border border-slate-300 px-4 py-3 text-center text-base font-medium text-slate-800 sm:col-span-2 sm:order-last">
              {item.usedAt ? "↩ Move back to New" : "✓ Mark as used"}</button>)}
          <a href={src} download={`${item.name}.${item.kind === "video" ? "mp4" : "jpg"}`} className="rounded-xl border border-slate-300 px-4 py-3 text-center text-base font-medium text-slate-800">Download</a>
        </div>

        {canEdit && (
          <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <label className="block text-sm font-medium text-slate-700">Name
              <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base" />
            </label>
            <label className="block text-sm font-medium text-slate-700">Folder
              <select value={folder} onChange={(e) => setFolder(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base">
                <option value="">No folder</option>
                {folders.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </label>
            {error && <p className="text-sm text-red-700">{error}</p>}
            <div className="flex items-center justify-between gap-2">
              <button type="button" disabled={busy} onClick={save} className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">Save</button>
              <details className="confirm-pop">
                <summary className="cursor-pointer rounded-xl px-4 py-2.5 text-sm font-medium text-red-700 ring-1 ring-red-200">Delete</summary>
                <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
                  <p className="font-semibold text-slate-900">Delete &ldquo;{item.name}&rdquo;?</p>
                  <p className="text-sm text-slate-600">Posts already on Instagram aren&apos;t affected.</p>
                  <button type="button" onClick={onDelete} className="w-full rounded-xl bg-red-600 px-4 py-2.5 font-semibold text-white">Delete</button>
                </div>
              </details>
            </div>
          </div>)}
      </div>
    </div>
  );
}

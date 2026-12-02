"use client";
/** Try again (a post that didn't go out) and Delete, under a Social calendar post. */
import { useState } from "react";
import { useRouter } from "next/navigation";

export function PostActions({ id, status, connected }: { id: string; status: string; connected: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function retry() {
    setBusy("Posting to Instagram…"); setError("");
    const r = await fetch(`/api/social/posts/${id}/publish`, { method: "POST" }).then((x) => x.json()).catch(() => ({ error: "Couldn't reach RyzeOS. Try again." }));
    setBusy("");
    if (r.status === "failed" || (r.error && !r.status)) setError(r.error ?? "It didn't go out.");
    router.refresh();
  }
  async function remove() {
    setBusy("Deleting…"); setError("");
    const r = await fetch(`/api/social/posts/${id}`, { method: "DELETE" }).then((x) => x.json()).catch(() => ({ error: "Couldn't reach RyzeOS. Try again." }));
    if (r.error) { setBusy(""); setError(r.error); return; }
    router.push("/social?ok=Post+deleted.");
    router.refresh();
  }

  return (
    <div className="space-y-2 border-t border-slate-200 pt-4">
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}
      {busy && <p className="text-sm font-medium text-violet-800">{busy}</p>}
      <div className="flex flex-wrap gap-2">
        {status === "failed" && connected && <button type="button" disabled={!!busy} onClick={retry} className="rounded-xl bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">Try again now</button>}
        {status !== "publishing" && (
          <details className="confirm-pop">
            <summary className="cursor-pointer rounded-xl border border-red-200 px-5 py-2.5 text-sm font-medium text-red-700">{status === "published" ? "Remove from calendar" : "Delete post"}</summary>
            <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
              <p className="font-semibold text-slate-900">{status === "published" ? "Remove this post from the calendar?" : "Delete this post?"}</p>
              <p className="text-sm text-slate-600">{status === "published"
                ? "It stays on Instagram. To take it down there, delete it in the Instagram app."
                : "It won't be posted, and its photos and videos are removed from RyzeOS."}</p>
              <button type="button" disabled={!!busy} onClick={remove} className="w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white">{status === "published" ? "Remove" : "Delete"}</button>
            </div>
          </details>)}
      </div>
    </div>
  );
}

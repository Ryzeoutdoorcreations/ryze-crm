"use client";
import { useFormStatus } from "react-dom";
import { importAction } from "@/app/(app)/academy/manage/onyx/actions";

function Go() {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="w-full rounded-xl bg-violet-700 py-3 font-semibold text-white disabled:opacity-60">{pending ? "Reading… (up to 30 seconds)" : "Pull out the facts"}</button>;
}

export function ImportForm() {
  const field = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base";
  return (
    <form action={importAction} className="space-y-3">
      <label className="block text-sm font-medium text-slate-700">PDF, photo or text file (up to 4.5 MB)
        <input type="file" name="file" accept="application/pdf,image/*,text/plain,.txt,.md,.csv" className={field} />
      </label>
      <label className="block text-sm font-medium text-slate-700">Or paste text
        <textarea name="text" rows={8} placeholder="Paste a spec sheet, an email from a supplier, your notes…" className={field} />
      </label>
      <label className="block text-sm font-medium text-slate-700">These facts are
        <select name="source" defaultValue="ryze" className={field}>
          <option value="ryze">Ryze standards (our products, our way)</option>
          <option value="general">General industry knowledge</option>
        </select>
      </label>
      <Go />
    </form>
  );
}

"use client";
import { useState } from "react";

export function CopyBox({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <pre className="whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-3 text-sm text-slate-800 font-sans">{text}</pre>
      <button type="button" onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}
        className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">{copied ? "Copied" : "Copy message"}</button>
    </div>
  );
}

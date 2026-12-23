"use client";
import { useState } from "react";

/** Copies the whole transcript, to paste into a message or a document. */
export function CopyText({ text }: { text: string }) {
  const [said, setSaid] = useState("Copy");
  const copy = () => navigator.clipboard.writeText(text).then(() => setSaid("Copied"), () => setSaid("Couldn't copy")).then(() => { setTimeout(() => setSaid("Copy"), 2000); });
  return <button type="button" onClick={() => void copy()} className="min-h-10 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700">{said}</button>;
}

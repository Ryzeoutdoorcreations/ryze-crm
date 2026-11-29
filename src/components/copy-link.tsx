"use client";
import { useState } from "react";

/** A button that copies a link (e.g. the customer's invoice) to paste into a text or email. */
export function CopyLink({ text, label = "Copy customer link", className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return <button type="button" className={className} onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>{copied ? "Copied ✓" : label}</button>;
}

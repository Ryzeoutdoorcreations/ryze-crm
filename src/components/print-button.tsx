"use client";
/**
 * Opens the print dialog (which can also save a PDF).
 * In the iPhone/iPad app window.print() does nothing (David 2026-12-09: "when I click on print, nothing happens"),
 * so the app prints the screen itself (PrintPage in ios/App/App/ShareImage.swift, app 1.6+). Older app builds
 * open `appUrl` in Safari, which can print (the customer invoice page prints itself when it ends in ?print=1).
 */
import { useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { inApp } from "@/lib/native-app";

const PrintPage = registerPlugin<{ printPage(o: { name: string }): Promise<{ done: boolean }> }>("PrintPage");

export function PrintButton({ label = "Print", appUrl, className = "rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700" }: { label?: string; appUrl?: string; className?: string }) {
  const [msg, setMsg] = useState("");
  const print = async () => {
    setMsg("");
    if (!inApp()) { window.print(); return; }
    if (Capacitor.isPluginAvailable("PrintPage")) {
      try { await PrintPage.printPage({ name: document.title || "RyzeOS" }); return; } catch { /* fall through */ }
    }
    if (appUrl) {
      // A new-tab link leaves the app for Safari, same as "Customer view".
      const a = document.createElement("a"); a.href = appUrl; a.target = "_blank"; a.rel = "noreferrer";
      document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    setMsg("Update the RyzeOS app to print from here.");
  };
  return (
    <>
      <button type="button" onClick={print} className={className}>{label}</button>
      {msg && <span className="text-sm text-red-700 print:hidden">{msg}</span>}
    </>
  );
}

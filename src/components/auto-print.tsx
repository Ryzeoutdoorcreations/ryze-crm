"use client";
/** Opens the print dialog once the page has loaded (pages opened with ?print=1, e.g. from an older iPhone app build). */
import { useEffect } from "react";

export function AutoPrint() {
  useEffect(() => { const t = setTimeout(() => window.print(), 600); return () => clearTimeout(t); }, []);
  return null;
}

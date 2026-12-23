"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Refreshes the page every so often while the transcript or recap is still on its way. */
export function KeepChecking({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) router.refresh(); }, seconds * 1000); return () => clearInterval(t); }, [router, seconds]);
  return null;
}

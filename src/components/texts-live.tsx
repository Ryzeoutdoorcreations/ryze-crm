"use client";
/**
 * Keeps the 📱 Texts inbox live (Ron 2026-12-09: customer texts should show here like Jobber's inbox, so nobody has to keep
 * GoHighLevel open): asks GoHighLevel for anything new when the inbox opens, then refreshes the list every 20 seconds.
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { checkTextsNowAction } from "@/app/(app)/texts/actions";

export function TextsLive() {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    const check = async () => {
      if (document.hidden) return;
      try { await checkTextsNowAction(); } catch {}
      if (live) router.refresh();
    };
    void check();
    const t = setInterval(check, 20_000);
    document.addEventListener("visibilitychange", check);
    return () => { live = false; clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, [router]);
  return null;
}

"use client";
import { useEffect } from "react";
import { calCookieName, type CalMemory } from "@/lib/calendar-memory";

/** Saves what the calendar is showing now, so coming back to /schedule opens it the same way. */
export function RememberFilters({ userId, value }: { userId: string; value: CalMemory }) {
  const json = JSON.stringify(value);
  useEffect(() => {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${calCookieName(userId)}=${encodeURIComponent(json)}; Path=/; Max-Age=${60 * 60 * 24 * 400}; SameSite=Lax${secure}`;
  }, [userId, json]);
  return null;
}

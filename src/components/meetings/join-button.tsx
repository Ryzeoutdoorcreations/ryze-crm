"use client";
import { useEffect } from "react";

export const OPEN_MEETING = "ryze:meeting";
export const openCall = (id: string) => window.dispatchEvent(new CustomEvent(OPEN_MEETING, { detail: { id } }));

/** Opens the call screen (MeetingDock, mounted on every page). auto = open it as soon as the page loads (Meet now). */
export function JoinButton({ id, auto, className, children }: { id: string; auto?: boolean; className?: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!auto) return;
    window.history.replaceState(window.history.state, "", window.location.pathname); // so a refresh doesn't reopen it
    openCall(id);
  }, [auto, id]);
  return <button type="button" onClick={() => openCall(id)} className={className}>{children}</button>;
}

import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getSession } from "../auth";

/** The Jobber migration is for Owners only (David, 2026-12-02). Returns the session or null. */
export async function ownerSession() {
  const s = await getSession();
  return s && s.user.role.key === "owner" ? s : null;
}

/** Key the Netlify background function sends to /api/public/jobber-step (derived from AUTH_SECRET, like the automations key). */
export const stepKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-jobber-step").digest("hex");
export function stepKeyOk(given: string | null) {
  if (!process.env.AUTH_SECRET || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(stepKey());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Starts the background function that keeps a run going for up to 15 minutes (Netlify only). Never throws. */
export async function kickBackground() {
  const base = process.env.URL;
  if (!base || !process.env.NETLIFY) return;
  await fetch(`${base}/.netlify/functions/jobber-migrate-background`, { method: "POST", headers: { "x-ryze-key": stepKey() } }).catch((e) => console.error("jobber background kick", e));
}

export function redirectUri(req: Request) {
  if (process.env.JOBBER_REDIRECT_URI) return process.env.JOBBER_REDIRECT_URI;
  const u = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? u.host;
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  return `${proto}://${host}/api/jobber/oauth/callback`;
}

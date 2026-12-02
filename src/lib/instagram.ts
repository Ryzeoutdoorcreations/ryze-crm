/**
 * Posting to the business Instagram (Social calendar, David 2026-12-02).
 *
 * Uses Instagram's own API ("Instagram API with Instagram Login", graph.instagram.com): no Facebook Page and no
 * third-party scheduler needed. David makes a Meta app once, generates an access token for @ryze_outdoorcreations and
 * pastes it on /social/connect. The token lasts 60 days; RyzeOS renews it every week by itself.
 *
 * Instagram has no "post later" in its API, so RyzeOS does the waiting: every 5 minutes
 * (netlify/functions/publish-social.mts → /api/public/social-publish) it posts whatever is due. A post goes out in
 * steps: Instagram downloads each photo or video from a signed RyzeOS link (an upload "container"), processes it
 * (videos take a minute or more), then it's published. Those steps can span several runs.
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { publicMediaUrl, SOCIAL_MEDIA_SELECT, deleteSocialMedia } from "@/lib/social-media";
import { postProblem, isPostType } from "@/lib/social-rules";

// INSTAGRAM_API_BASE is only for testing against a stand-in server.
const API = process.env.INSTAGRAM_API_BASE ?? "https://graph.instagram.com";
const SETTING = "instagram.connection";

export type IgConnection = {
  token: string; userId: string; username: string; picture: string | null; accountType: string | null;
  connectedAt: string; connectedById: string; refreshedAt: string; expiresAt: string | null;
  lastError?: string | null;
};
/** What the screens may show (never the token). */
export type IgStatus = { connected: false } | { connected: true; username: string; picture: string | null; expiresAt: string | null; lastError: string | null };

class IgError extends Error {
  constructor(msg: string, public code?: number, public transient = false) { super(msg); }
}

async function ig<T = Record<string, unknown>>(path: string, token: string, opts: { method?: "GET" | "POST"; params?: Record<string, string | undefined> } = {}): Promise<T> {
  const params = new URLSearchParams({ access_token: token });
  for (const [k, v] of Object.entries(opts.params ?? {})) if (v !== undefined) params.set(k, v);
  const method = opts.method ?? "GET";
  const url = `${API}/${path.replace(/^\//, "")}${method === "GET" ? `?${params}` : ""}`;
  let res: Response;
  try {
    res = await fetch(url, { method, headers: method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {},
      body: method === "POST" ? params : undefined, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    throw new IgError(`Couldn't reach Instagram (${(e as Error).message}).`, undefined, true);
  }
  const j = await res.json().catch(() => ({})) as { error?: { message?: string; error_user_msg?: string; code?: number; is_transient?: boolean } } & T;
  if (!res.ok || j.error) {
    const e = j.error ?? {};
    const msg = e.error_user_msg || e.message || `Instagram answered ${res.status}.`;
    throw new IgError(msg, e.code, !!e.is_transient || res.status >= 500 || e.code === 4 || e.code === 2);
  }
  return j;
}

// ───────────── The connection ─────────────

export async function igConnection(): Promise<IgConnection | null> {
  const r = await db.setting.findUnique({ where: { key: SETTING } });
  const v = r?.value as IgConnection | null | undefined;
  return v?.token ? v : null;
}

export async function igStatus(): Promise<IgStatus> {
  const c = await igConnection();
  return c ? { connected: true, username: c.username, picture: c.picture, expiresAt: c.expiresAt, lastError: c.lastError ?? null } : { connected: false };
}

async function saveConnection(c: IgConnection, userId: string | null) {
  await db.setting.upsert({ where: { key: SETTING }, update: { value: c, updatedById: userId }, create: { key: SETTING, value: c, updatedById: userId } });
}

/** Checks a pasted token with Instagram and saves it. Returns the account's @name. */
export async function connectInstagram(rawToken: string, userId: string) {
  const token = rawToken.trim().replace(/^Bearer\s+/i, "");
  if (!/^[A-Za-z0-9_\-|.]{40,}$/.test(token)) throw new Error("That doesn't look like an access token. Copy the whole token from the Meta dashboard (it's long and starts with IG).");
  const me = await ig<{ user_id?: string; id?: string; username?: string; profile_picture_url?: string; account_type?: string }>("me", token,
    { params: { fields: "user_id,username,profile_picture_url,account_type" } })
    .catch((e: Error) => { throw new Error(`Instagram didn't accept that token: ${e.message}`); });
  const igId = me.user_id ?? me.id;
  if (!igId || !me.username) throw new Error("Instagram didn't say which account this token is for. Generate a new token and try again.");
  if (me.account_type && !/business|creator|media_creator/i.test(me.account_type)) throw new Error(`@${me.username} is a personal account. Switch it to a Business or Creator account in the Instagram app first (Settings › Account type and tools).`);
  // A token from the dashboard is already a 60-day one; renewing right away also tells us when it runs out.
  let expiresAt: string | null = null, final = token;
  try {
    const r = await ig<{ access_token: string; expires_in: number }>("refresh_access_token", token, { params: { grant_type: "ig_refresh_token" } });
    if (r.access_token) { final = r.access_token; expiresAt = new Date(Date.now() + r.expires_in * 1000).toISOString(); }
  } catch { /* a brand-new token can't be renewed for 24 hours; the weekly renewal catches it */ }
  const now = new Date().toISOString();
  await saveConnection({ token: final, userId: igId, username: me.username, picture: me.profile_picture_url ?? null, accountType: me.account_type ?? null,
    connectedAt: now, connectedById: userId, refreshedAt: now, expiresAt, lastError: null }, userId);
  await audit(userId, "setting", SETTING, "instagram_connect", { username: me.username });
  return me.username;
}

export async function disconnectInstagram(userId: string) {
  await db.setting.deleteMany({ where: { key: SETTING } });
  await audit(userId, "setting", SETTING, "instagram_disconnect");
}

/** Renews the token once a week (it lasts 60 days; Instagram allows renewing after the first day). */
async function refreshIfOld(c: IgConnection): Promise<IgConnection> {
  if (Date.now() - new Date(c.refreshedAt).getTime() < 7 * 86_400_000) return c;
  try {
    const r = await ig<{ access_token: string; expires_in: number }>("refresh_access_token", c.token, { params: { grant_type: "ig_refresh_token" } });
    const next = { ...c, token: r.access_token || c.token, refreshedAt: new Date().toISOString(), expiresAt: r.expires_in ? new Date(Date.now() + r.expires_in * 1000).toISOString() : c.expiresAt, lastError: null };
    await saveConnection(next, null);
    return next;
  } catch (e) {
    console.error("instagram: token refresh failed", e);
    await saveConnection({ ...c, lastError: `Couldn't renew the Instagram connection: ${(e as Error).message}` }, null);
    return c;
  }
}

// ───────────── Posting ─────────────

type Containers = { children: string[]; parent?: string; startedAt: string; fallback?: boolean };
const MAX_WAIT_MS = 45 * 60_000;
const MAX_ATTEMPTS = 3;

const postInclude = { media: { orderBy: { order: "asc" as const }, select: { ...SOCIAL_MEDIA_SELECT, durationS: true } } };
type PostRow = NonNullable<Awaited<ReturnType<typeof loadPost>>>;
const loadPost = (id: string) => db.socialPost.findUnique({ where: { id }, include: postInclude });

/** Takes the post for this run (only one run works on a post at a time). */
async function claim(id: string) {
  const now = new Date();
  const r = await db.socialPost.updateMany({ where: { id, status: { in: ["scheduled", "publishing"] }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(now.getTime() + 90_000) } });
  return r.count === 1;
}
const release = (id: string, data: Parameters<typeof db.socialPost.update>[0]["data"] = {}) =>
  db.socialPost.update({ where: { id }, data: { ...data, lockedUntil: null } });

/** Step 1: hand Instagram the links to download. */
async function createContainers(c: IgConnection, p: PostRow, fallback: boolean): Promise<Containers> {
  const caption = p.caption.trim() || undefined;
  const url = (m: PostRow["media"][number]) => publicMediaUrl(m, !fallback);
  const one = (m: PostRow["media"][number], extra: Record<string, string | undefined>) =>
    ig<{ id: string }>(`${c.userId}/media`, c.token, { method: "POST", params: { ...(m.kind === "video" ? { video_url: url(m) } : { image_url: url(m) }), ...extra } });
  const startedAt = new Date().toISOString();
  if (p.type === "story") {
    const r = await one(p.media[0], { media_type: "STORIES" });
    return { children: [r.id], parent: r.id, startedAt, fallback };
  }
  if (p.type === "reel" || (p.media.length === 1 && p.media[0].kind === "video")) {
    const r = await one(p.media[0], { media_type: "REELS", caption, share_to_feed: "true" });
    return { children: [r.id], parent: r.id, startedAt, fallback };
  }
  if (p.media.length === 1) {
    const r = await one(p.media[0], { caption });
    return { children: [r.id], parent: r.id, startedAt, fallback };
  }
  const children: string[] = [];
  for (const m of p.media) children.push((await one(m, { is_carousel_item: "true", ...(m.kind === "video" ? { media_type: "VIDEO" } : {}) })).id);
  return { children, startedAt, fallback };
}

type Check = "ready" | "waiting" | { error: string };
async function containerState(c: IgConnection, id: string): Promise<Check> {
  const r = await ig<{ status_code?: string; status?: string }>(id, c.token, { params: { fields: "status_code,status" } });
  if (r.status_code === "FINISHED" || r.status_code === "PUBLISHED") return "ready";
  if (r.status_code === "ERROR" || r.status_code === "EXPIRED") return { error: r.status || `Instagram couldn't process the file (${r.status_code}).` };
  return "waiting";
}

async function allReady(c: IgConnection, ids: string[], waitMs: number): Promise<Check> {
  const until = Date.now() + waitMs;
  for (;;) {
    let waiting = false;
    for (const id of ids) {
      const s = await containerState(c, id);
      if (typeof s === "object") return s;
      if (s === "waiting") waiting = true;
    }
    if (!waiting) return "ready";
    if (Date.now() > until) return "waiting";
    await new Promise((r) => setTimeout(r, 2500));
  }
}

/** Tells whoever made the post (and whoever last changed it) that it didn't go out. */
async function tellFailed(p: PostRow, reason: string) {
  await notify([p.createdById, p.updatedById].filter((x): x is string => !!x), "social",
    { title: "Instagram post didn't go out", body: reason.slice(0, 300), url: `/social/${p.id}` }).catch(() => {});
}

async function fail(p: PostRow, reason: string) {
  await release(p.id, { status: "failed", error: reason, containers: Prisma.DbNull });
  await tellFailed(p, reason);
  return { id: p.id, result: "failed", reason };
}

/** Moves one post as far along as it can go in this run. waitMs = how long to wait for Instagram to process here. */
export async function advancePost(id: string, waitMs = 8000): Promise<{ id: string; result: string; reason?: string }> {
  if (!(await claim(id))) return { id, result: "busy" };
  const p = await loadPost(id);
  if (!p) return { id, result: "gone" };
  try {
    let c = await igConnection();
    if (!c) {
      await release(id);
      return { id, result: "not connected" };
    }
    c = await refreshIfOld(c);
    const problem = isPostType(p.type) ? postProblem(p.type, p.caption, p.media.map((m) => ({ kind: m.kind as "photo" | "video", durationS: m.durationS, sizeBytes: m.sizeBytes }))) : "Unknown post type.";
    if (problem) return await fail(p, problem);
    if (p.media.some((m) => m.kind === "video" && !m.chunks)) return await fail(p, "A video on this post never finished uploading. Remove it and add it again.");

    let cont = p.containers as Containers | null;
    if (!cont || p.status === "scheduled") {
      cont = await createContainers(c, p, p.attempts > 0);
      await db.socialPost.update({ where: { id }, data: { status: "publishing", containers: cont, error: null } });
    }
    const ready = await allReady(c, cont.parent ? [cont.parent] : cont.children, waitMs);
    if (typeof ready === "object") throw new IgError(ready.error);
    if (ready === "waiting") {
      if (Date.now() - new Date(cont.startedAt).getTime() > MAX_WAIT_MS) throw new IgError("Instagram was still processing the video after 45 minutes.");
      await release(id);
      return { id, result: "processing" };
    }
    if (!cont.parent) {
      const parent = await ig<{ id: string }>(`${c.userId}/media`, c.token, { method: "POST", params: { media_type: "CAROUSEL", children: cont.children.join(","), caption: p.caption.trim() || undefined } });
      cont = { ...cont, parent: parent.id };
      await db.socialPost.update({ where: { id }, data: { containers: cont } });
      const r2 = await allReady(c, [parent.id], Math.max(waitMs, 3000));
      if (typeof r2 === "object") throw new IgError(r2.error);
      if (r2 === "waiting") { await release(id); return { id, result: "processing" }; }
    }
    const pub = await ig<{ id: string }>(`${c.userId}/media_publish`, c.token, { method: "POST", params: { creation_id: cont.parent! } });
    const link = await ig<{ permalink?: string }>(pub.id, c.token, { params: { fields: "permalink" } }).catch(() => ({ permalink: undefined }));
    await release(id, { status: "published", igMediaId: pub.id, permalink: link.permalink ?? null, publishedAt: new Date(), error: null, containers: Prisma.DbNull });
    await audit(p.updatedById ?? p.createdById, "social_post", id, "instagram_published", { igMediaId: pub.id });
    return { id, result: "published" };
  } catch (e) {
    const err = e as IgError;
    const attempts = p.attempts + 1;
    console.error("instagram: post", id, err);
    if (err.code === 190) {
      // The token stopped working (password change, removed from the app, or expired).
      const c = await igConnection();
      if (c) await saveConnection({ ...c, lastError: `Instagram stopped accepting the connection: ${err.message} Reconnect on the Social page.` }, null);
    }
    // Try again in the next run (from the start, and with the plain link for videos) a couple of times before giving up.
    if (attempts < MAX_ATTEMPTS && err.code !== 190 && !/aspect ratio|caption|hashtag|format|not supported/i.test(err.message)) {
      await release(id, { status: "scheduled", attempts, error: `Retrying: ${err.message}`, containers: Prisma.DbNull });
      return { id, result: "retry", reason: err.message };
    }
    await db.socialPost.update({ where: { id }, data: { attempts } });
    return await fail(p, err.message);
  }
}

/** The 5-minute run: everything due, plus posts Instagram is still processing. Also tidies up abandoned uploads. */
export async function runSocialPublisher() {
  const due = await db.socialPost.findMany({
    where: { OR: [{ status: "scheduled", scheduledAt: { lte: new Date() } }, { status: "publishing" }] },
    orderBy: { scheduledAt: "asc" }, take: 5, select: { id: true } });
  const started = Date.now(), results = [];
  for (const p of due) {
    // Stay well inside the function's time limit; anything left waits for the next run.
    if (Date.now() - started > 15_000) break;
    results.push(await advancePost(p.id, 5000));
  }
  // Photos and videos uploaded on the form but never saved to a post (the page was closed).
  const orphans = await db.socialMedia.findMany({ where: { postId: null, createdAt: { lt: new Date(Date.now() - 86_400_000) } }, select: { id: true }, take: 50 });
  if (orphans.length) await deleteSocialMedia(orphans.map((o) => o.id));
  // Renew the token even in weeks with no posts.
  const c = await igConnection();
  if (c) await refreshIfOld(c);
  return results;
}

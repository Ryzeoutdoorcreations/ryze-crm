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
import { markLibraryUsed } from "@/lib/social-library";

// INSTAGRAM_API_BASE / INSTAGRAM_FB_API_BASE are only for testing against a stand-in server.
const API = process.env.INSTAGRAM_API_BASE ?? "https://graph.instagram.com";
const FB_VERSION = "v26.0";
const FB_API = process.env.INSTAGRAM_FB_API_BASE ?? `https://graph.facebook.com/${FB_VERSION}`;
const SETTING = "instagram.connection";

export type IgConnection = {
  token: string; userId: string; username: string; picture: string | null; accountType: string | null;
  connectedAt: string; connectedById: string; refreshedAt: string; expiresAt: string | null;
  lastError?: string | null;
  /** "facebook" = connected through Facebook Login for Business (Meta's "Unified login", required for apps made after
   *  late 2026): same publishing calls, but on graph.facebook.com and with a Facebook token. Missing = Instagram Login. */
  via?: "instagram" | "facebook";
};
/** What the screens may show (never the token). */
export type IgStatus = { connected: false } | { connected: true; username: string; picture: string | null; expiresAt: string | null; lastError: string | null };

class IgError extends Error {
  constructor(msg: string, public code?: number, public transient = false) { super(msg); }
}

type IgOpts = { method?: "GET" | "POST"; params?: Record<string, string | undefined>; base?: string };
async function ig<T = Record<string, unknown>>(path: string, token: string, opts: IgOpts = {}): Promise<T> {
  const params = new URLSearchParams(token ? { access_token: token } : {});
  for (const [k, v] of Object.entries(opts.params ?? {})) if (v !== undefined) params.set(k, v);
  const method = opts.method ?? "GET";
  const url = `${opts.base ?? API}/${path.replace(/^\//, "")}${method === "GET" ? `?${params}` : ""}`;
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

/** One call for a saved connection, on the right host for how it was connected. */
const call = <T = Record<string, unknown>>(c: IgConnection, path: string, opts: IgOpts = {}) =>
  ig<T>(path, c.token, { ...opts, base: c.via === "facebook" ? FB_API : API });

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
  if (!/^[A-Za-z0-9_\-|.]{40,}$/.test(token)) throw new Error("That doesn't look like an access token. Copy the whole token from the Meta dashboard (it's long and starts with IG or EAA).");
  // A Facebook token (Graph API Explorer, or a system user's token from Business settings).
  if (token.startsWith("EAA")) return connectWithFacebookToken(token, userId);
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
  if (c.via === "facebook") {
    // Facebook tokens can't be renewed by themselves; the default "Unified login" one never runs out. Warn ahead if this one does.
    const soon = c.expiresAt && new Date(c.expiresAt).getTime() - Date.now() < 10 * 86_400_000;
    const next = { ...c, refreshedAt: new Date().toISOString(), lastError: soon ? "The Instagram connection runs out soon. Press Connect with Facebook again on the Social › Connect page." : c.lastError ?? null };
    await saveConnection(next, null);
    return next;
  }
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

// ───────────── Connect with Facebook (Meta "Unified login") ─────────────
// Meta apps made after late 2026 can't use "API setup with Instagram login". They get "API setup with Unified login":
// Facebook Login for Business with a configuration (config_id) that lists the Instagram permissions. The owner signs
// in with Facebook, picks the business Instagram, and Meta hands back a token (by default a business system-user token
// that never expires). Posting then uses the same calls as before, on graph.facebook.com.

const APP_SETTING = "instagram.app";
type MetaAppSaved = { appId: string; appSecret: string; configId: string };
export type MetaAppStatus = { appId: string; configId: string; hasSecret: boolean; fromEnv: boolean; redirectUri: string };

export const fbRedirectUri = () => process.env.META_REDIRECT_URI?.trim() || `${(process.env.URL || "https://ryzeos.net").replace(/\/$/, "")}/api/social/instagram/callback`;

async function metaApp(): Promise<MetaAppSaved & { fromEnv: boolean }> {
  const r = await db.setting.findUnique({ where: { key: APP_SETTING } });
  const v = (r?.value ?? {}) as Partial<MetaAppSaved>;
  const env = { appId: process.env.META_APP_ID?.trim(), appSecret: process.env.META_APP_SECRET?.trim(), configId: process.env.META_IG_CONFIG_ID?.trim() };
  return { appId: env.appId || v.appId || "", appSecret: env.appSecret || v.appSecret || "", configId: env.configId || v.configId || "", fromEnv: !!(env.appId && env.appSecret) };
}

/** What the Connect page shows about the Meta app (never the secret). */
export async function metaAppStatus(): Promise<MetaAppStatus> {
  const a = await metaApp();
  return { appId: a.appId, configId: a.configId, hasSecret: !!a.appSecret, fromEnv: a.fromEnv, redirectUri: fbRedirectUri() };
}
export const metaAppReady = (a: MetaAppStatus) => !!(a.appId && a.configId && a.hasSecret);

/** Saves the App ID, Configuration ID and (when typed) App secret from the Meta dashboard. */
export async function saveMetaApp(input: { appId: string; configId: string; appSecret: string }, userId: string) {
  const appId = input.appId.trim(), configId = input.configId.trim(), secret = input.appSecret.trim();
  if (!/^\d{6,20}$/.test(appId)) throw new Error("The App ID is a long number. Find it in the Meta dashboard under App settings › Basic.");
  if (!/^\d{6,20}$/.test(configId)) throw new Error("The Configuration ID is a long number. It shows after you create the configuration under API setup with Unified login.");
  if (secret && !/^[a-f0-9]{32}$/i.test(secret)) throw new Error("The App secret is 32 letters and numbers. In App settings › Basic, press Show next to App secret and copy all of it.");
  const r = await db.setting.findUnique({ where: { key: APP_SETTING } });
  const prev = (r?.value ?? {}) as Partial<MetaAppSaved>;
  const appSecret = secret || prev.appSecret || "";
  if (!appSecret) throw new Error("Paste the App secret too (App settings › Basic › App secret › Show).");
  const value: MetaAppSaved = { appId, configId, appSecret };
  await db.setting.upsert({ where: { key: APP_SETTING }, update: { value, updatedById: userId }, create: { key: APP_SETTING, value, updatedById: userId } });
  await audit(userId, "setting", APP_SETTING, "meta_app_saved", { appId, configId });
}

export async function fbAuthorizeUrl(state: string) {
  const a = await metaApp();
  if (!a.appId || !a.appSecret || !a.configId) throw new Error("Save the App ID, App secret and Configuration ID first (step 2 on this page).");
  const q = new URLSearchParams({ client_id: a.appId, config_id: a.configId, redirect_uri: fbRedirectUri(), response_type: "code", override_default_response_type: "true", state });
  return `https://www.facebook.com/${FB_VERSION}/dialog/oauth?${q}`;
}

type FoundAccount = { id: string; username: string; picture: string | null; token: string };

/** Which Instagram accounts this Facebook token can post to. */
async function findInstagramAccounts(token: string): Promise<FoundAccount[]> {
  const fb = <T,>(path: string, params: Record<string, string> = {}) => ig<T>(path, token, { params, base: FB_API });
  const found: FoundAccount[] = [];
  const add = (a: { id?: string; username?: string; profile_picture_url?: string } | undefined, t: string) => {
    if (a?.id && !found.some((f) => f.id === a.id)) found.push({ id: a.id, username: a.username ?? "", picture: a.profile_picture_url ?? null, token: t });
  };
  // Unified login (system-user token): the accounts picked on Meta's screen.
  try {
    const r = await fb<{ data?: { id?: string; username?: string; profile_picture_url?: string }[] }>("me/assigned_instagram_accounts", { fields: "id,username,profile_picture_url" });
    for (const a of r.data ?? []) add(a, token);
  } catch { /* not a system-user token */ }
  // A person's token: Instagram accounts linked to their Facebook Pages (posting with the Page's token).
  if (!found.length) {
    try {
      const r = await fb<{ data?: { access_token?: string; instagram_business_account?: { id?: string; username?: string; profile_picture_url?: string } }[] }>(
        "me/accounts", { fields: "access_token,instagram_business_account{id,username,profile_picture_url}", limit: "100" });
      for (const p of r.data ?? []) add(p.instagram_business_account, p.access_token || token);
    } catch { /* no Pages permission */ }
  }
  // Fill in any missing @names.
  for (const f of found) {
    if (f.username) continue;
    const u = await ig<{ username?: string; profile_picture_url?: string }>(f.id, f.token, { params: { fields: "username,profile_picture_url" }, base: FB_API }).catch(() => ({} as { username?: string; profile_picture_url?: string }));
    f.username = u.username ?? ""; f.picture ??= u.profile_picture_url ?? null;
  }
  return found.filter((f) => f.username);
}

/** When a token runs out (null = never), asked with the app's own token. Best effort. */
async function tokenExpiry(token: string): Promise<string | null> {
  const a = await metaApp();
  if (!a.appId || !a.appSecret) return null;
  try {
    const r = await ig<{ data?: { expires_at?: number; data_access_expires_at?: number } }>("debug_token", `${a.appId}|${a.appSecret}`, { params: { input_token: token }, base: FB_API });
    const at = r.data?.expires_at;
    return at ? new Date(at * 1000).toISOString() : null;
  } catch { return null; }
}

/** Swaps a short (1-2 hour) person token for a 60-day one, when the app keys are saved. Page tokens made from it never run out. */
async function longLived(token: string): Promise<string> {
  const a = await metaApp();
  if (!a.appId || !a.appSecret) return token;
  try {
    const r = await ig<{ access_token?: string }>("oauth/access_token", token, { params: { grant_type: "fb_exchange_token", client_id: a.appId, client_secret: a.appSecret, fb_exchange_token: token }, base: FB_API });
    return r.access_token || token;
  } catch { return token; }
}

async function connectWithFacebookToken(rawToken: string, userId: string): Promise<string> {
  const token = await longLived(rawToken);
  const accounts = await findInstagramAccounts(token);
  if (!accounts.length) throw new Error("Facebook signed you in, but no Instagram business account came with it. On Meta's screen, make sure the business Instagram is checked (and that it's a Business or Creator account linked to your business portfolio or Facebook Page), then try again.");
  const pick = accounts.find((a) => /ryze/i.test(a.username)) ?? accounts[0];
  const now = new Date().toISOString();
  await saveConnection({ token: pick.token, userId: pick.id, username: pick.username, picture: pick.picture, accountType: "BUSINESS",
    connectedAt: now, connectedById: userId, refreshedAt: now, expiresAt: await tokenExpiry(pick.token), lastError: null, via: "facebook" }, userId);
  await audit(userId, "setting", SETTING, "instagram_connect", { username: pick.username, via: "facebook" });
  return pick.username;
}

/** Facebook sends the person back with a code; swap it for a token and save the Instagram account. Returns the @name. */
export async function fbFinishConnect(code: string, userId: string): Promise<string> {
  const a = await metaApp();
  if (!a.appId || !a.appSecret) throw new Error("The Meta app keys are missing. Save them on this page and press Connect with Facebook again.");
  const r = await ig<{ access_token?: string }>("oauth/access_token", "", { params: { client_id: a.appId, client_secret: a.appSecret, redirect_uri: fbRedirectUri(), code }, base: FB_API })
    .catch((e: Error) => { throw new Error(`Facebook didn't finish the sign-in: ${e.message}`); });
  if (!r.access_token) throw new Error("Facebook didn't send back a token. Press Connect with Facebook again.");
  return connectWithFacebookToken(r.access_token, userId);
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
    call<{ id: string }>(c, `${c.userId}/media`, { method: "POST", params: { ...(m.kind === "video" ? { video_url: url(m) } : { image_url: url(m) }), ...extra } });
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
  const r = await call<{ status_code?: string; status?: string }>(c, id, { params: { fields: "status_code,status" } });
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
    { title: "Instagram post didn't go out", body: reason.slice(0, 300), url: `/social/${p.id}` }, { alert: "social_failed" }).catch(() => {});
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
      const parent = await call<{ id: string }>(c, `${c.userId}/media`, { method: "POST", params: { media_type: "CAROUSEL", children: cont.children.join(","), caption: p.caption.trim() || undefined } });
      cont = { ...cont, parent: parent.id };
      await db.socialPost.update({ where: { id }, data: { containers: cont } });
      const r2 = await allReady(c, [parent.id], Math.max(waitMs, 3000));
      if (typeof r2 === "object") throw new IgError(r2.error);
      if (r2 === "waiting") { await release(id); return { id, result: "processing" }; }
    }
    const pub = await call<{ id: string }>(c, `${c.userId}/media_publish`, { method: "POST", params: { creation_id: cont.parent! } });
    const link = await call<{ permalink?: string }>(c, pub.id, { params: { fields: "permalink" } }).catch(() => ({ permalink: undefined }));
    await markLibraryUsed(id).catch((e) => console.error("social: mark library used", e));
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
  const orphans = await db.socialMedia.findMany({ where: { postId: null, library: false, createdAt: { lt: new Date(Date.now() - 86_400_000) } }, select: { id: true }, take: 50 });
  if (orphans.length) await deleteSocialMedia(orphans.map((o) => o.id));
  // Renew the token even in weeks with no posts.
  const c = await igConnection();
  if (c) await refreshIfOld(c);
  return results;
}

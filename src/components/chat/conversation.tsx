"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ChatMsg, ChatReactionGroup, ChatReplyTo } from "@/lib/chat";
import { shrinkImage } from "@/components/image-shrinker";
import { useShell } from "./messages-shell";
import { Avatar, clock, dayLabel, getJson, sameDay } from "./util";
import { ChannelDetails, type Person } from "./channel-details";
import { GifPicker, isGif } from "./gif";
import { StarIcon } from "./icons";
import { SaleCardView } from "./sale-card";
import { ReviewCardView } from "./review-card";
import { AddReactionIcon, CopyIcon, MessageMenu, ReactionChips, ReplyIcon, WhoReacted, rememberEmoji, useLongPress, type MenuAction } from "./reactions";

/** Hard-press (or right-click) anywhere on a message opens its menu. Own component so each message gets its own timer. */
function Pressable({ onLong, className, children }: { onLong: () => void; className?: string; children: React.ReactNode }) {
  const press = useLongPress(onLong);
  return <div {...press.handlers} className={`select-none [-webkit-touch-callout:none] ${className ?? ""}`}>{children}</div>;
}

/** Shows its children only if still on screen after `ms` (so a quick send doesn't flash "Sending…" and jump). */
function Late({ ms, children }: { ms: number; children: React.ReactNode }) {
  const [show, setShow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setShow(true), ms); return () => clearTimeout(t); }, [ms]);
  return show ? <>{children}</> : null;
}

const byTime = (a: { at: string; state?: string }, b: { at: string; state?: string }) => a.at.localeCompare(b.at) || (a.state ? 1 : 0) - (b.state ? 1 : 0);
/** Same message, nothing changed (the live check often sends a message again). */
const sameMsg = (a: ChatMsg, b: ChatMsg) => a.id === b.id && a.body === b.body && a.deleted === b.deleted && !!a.edited === !!b.edited
  && JSON.stringify(a.reactions ?? []) === JSON.stringify(b.reactions ?? []) && JSON.stringify(a.card ?? null) === JSON.stringify(b.card ?? null)
  && JSON.stringify(a.replyTo ?? null) === JSON.stringify(b.replyTo ?? null) && a.files.length === b.files.length;

/** Short text for a message in the reply bar and menus. */
const snippet = (m: { body: string; files?: { mime: string }[]; card?: unknown }) =>
  isGif(m.body) ? "GIF" : m.body.trim() || (m.files?.length ? "📷 Photo" : m.card ? "RyzeOS post" : "");


/**
 * "Looking at it" also needs a touch, click, key or scroll in the last 2 minutes. Without this, a computer left on a
 * conversation (screen asleep, Chrome still in front) kept marking it read, so the phone never buzzed for it (2026-12-08).
 */
const IDLE_MS = 120_000;
let lastInput = Date.now();
if (typeof window !== "undefined") {
  const seen = () => { lastInput = Date.now(); };
  for (const ev of ["pointerdown", "keydown", "wheel", "touchstart", "scroll"]) window.addEventListener(ev, seen, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) seen(); });
}

export type ConvChannel = {
  id: string; kind: string; title: string; name: string; visibility: string; description: string; muted: boolean; team: boolean;
  members: Person[]; memberCount: number | null;
};
/** `k` keeps a sent message the same on screen when the server's copy replaces the "sending" one (no redraw or photo reload). */
type Local = ChatMsg & { state?: "sending" | "failed"; previews?: string[]; retry?: () => void; k?: string };

const MAX_FILES = 10, MAX_UPLOAD = 5_500_000;
const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

const MENTION_RE = /(@(?:here|channel|everyone|[A-Z][\w'-]*(?: [A-Z][\w'-]*)?))/g;

/** Links, and @mentions in bold (a mention of you also gets a yellow mark, like Slack). */
function Linkified({ text, meName }: { text: string; meName?: string }) {
  const parts = text.split(URL_RE);
  const first = meName?.split(" ")[0]?.toLowerCase();
  const isMe = (t: string) => { const n = t.slice(1).toLowerCase(); return ["here", "channel", "everyone"].includes(n) || n === meName?.toLowerCase() || n === first || n.split(" ")[0] === first; };
  return <>{parts.map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="underline [overflow-wrap:anywhere]">{p}</a>
    : p.split(MENTION_RE).map((t, j) => (j % 2 ? <b key={`${i}-${j}`} className={isMe(t) ? "rounded bg-amber-200 px-0.5 font-semibold text-slate-900" : "font-semibold"}>{t}</b> : t))))}</>;
}

/** The @ list above the message box: shows people whose name starts with what's typed after @. */
function useMentions(text: string, box: React.RefObject<HTMLTextAreaElement | null>, people: { id: string; name: string }[], setText: (t: string) => void, wholeRoom: boolean) {
  const [caret, setCaret] = useState(0);
  const before = text.slice(0, caret);
  const m = before.match(/(^|\s)@([\w'-]*(?: [\w'-]*)?)$/);
  const q = m ? m[2].toLowerCase() : null;
  const extra = wholeRoom ? [{ id: "@here", name: "here" }, { id: "@channel", name: "channel" }] : [];
  const list = q === null ? [] : [...people, ...extra].filter((p) => p.name.toLowerCase().startsWith(q) || p.name.toLowerCase().split(" ").some((w) => w.startsWith(q))).slice(0, 6);
  const pick = (name: string) => {
    const start = before.length - (m![2].length + 1);
    const next = `${text.slice(0, start)}@${name} ${text.slice(caret)}`;
    setText(next);
    const pos = start + name.length + 2;
    requestAnimationFrame(() => { const el = box.current; if (el) { el.focus(); el.setSelectionRange(pos, pos); setCaret(pos); } });
  };
  const track = () => setCaret(box.current?.selectionStart ?? 0);
  return { list, pick, track };
}

type RowActions = {
  sheet: (s: { id: string; grid?: boolean }) => void; react: (id: string, emoji: string) => void; who: (w: { id: string; emoji: string }) => void;
  reply: (m: Local) => void; remove: (id: string) => void; view: (src: string) => void; jump: (id: string) => void;
};

/**
 * One message. Drawn again only when that message (or the one above it) changes, not on every key typed in the
 * message box or every live check: redrawing every message per key made typing lag on phones (2026-12-10).
 */
const MessageRow = memo(function MessageRow({ m, prev, meId, meName, isManager, flash, act }: {
  m: Local; prev?: Local; meId: string; meName: string; isManager: boolean; flash: boolean; act: RowActions;
}) {
  const me = { id: meId, name: meName };
              const newDay = !prev || !sameDay(prev.at, m.at);
    const grouped = !newDay && prev && prev.userId === m.userId && new Date(m.at).getTime() - new Date(prev.at).getTime() < 5 * 60_000;
    const mine = m.userId === me.id;
    const served = m.state ? [] : m.files.filter((f) => f.mime.startsWith("image/")).map((f) => `/api/messages/file/${f.id}`);
    // Photos you just sent keep showing from the phone's copy, so they don't blink while the uploaded copy loads.
    const photos = m.previews?.length ? m.previews : served;
    const others = m.state ? [] : m.files.filter((f) => !f.mime.startsWith("image/"));
    const open = () => { if (!m.state) act.sheet({ id: m.id }); };
    const chips = !m.state && (m.reactions?.length ?? 0) > 0 && (
      <ReactionChips reactions={m.reactions!} meId={me.id} align={mine ? "end" : "start"} onToggle={(e) => act.react(m.id, e)}
        onAdd={() => act.sheet({ id: m.id, grid: true })} onWho={(e) => act.who({ id: m.id, emoji: e })} />
    );
    const hoverTools = !m.state && (
      <div className="flex items-center gap-0.5 self-center opacity-60 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
        <button type="button" onClick={() => act.sheet({ id: m.id, grid: true })} aria-label="Add reaction" title="Add reaction" className="hidden rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 md:block"><AddReactionIcon className="h-[18px] w-[18px]" /></button>
        <button type="button" onClick={() => act.reply(m)} aria-label="Reply" title="Reply" className="hidden rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 md:block"><ReplyIcon className="h-[18px] w-[18px]" /></button>
        <button type="button" onClick={open} aria-label="Message options" title="More" className="rounded-full px-1.5 text-slate-400 hover:text-slate-700">⋯</button>
      </div>
    );
    const flashing = flash ? "rounded-2xl bg-amber-100 transition-colors" : "transition-colors";
    if (m.card?.type === "sale" || m.card?.type === "review") return (
      <Fragment key={m.id}>
        {newDay && <div className="my-3 flex items-center gap-3 text-xs font-medium text-slate-400"><span className="h-px flex-1 bg-slate-200" />{dayLabel(m.at)}<span className="h-px flex-1 bg-slate-200" /></div>}
        <div id={`m-${m.id}`} className={`group mt-4 mb-2 flex flex-col items-center ${flashing}`}>
          <Pressable onLong={open}>
            {m.card.type === "sale" ? <SaleCardView card={m.card} id={m.id} at={m.at} /> : <ReviewCardView card={m.card} />}
          </Pressable>
          {chips}
          <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
            <span>Posted by RyzeOS · {clock(m.at)}</span>
            <button type="button" onClick={() => act.sheet({ id: m.id, grid: true })} className="opacity-60 hover:text-slate-700 md:opacity-0 md:group-hover:opacity-100">React</button>
            <button type="button" onClick={() => act.reply(m)} className="opacity-60 hover:text-slate-700 md:opacity-0 md:group-hover:opacity-100">Reply</button>
            {isManager && <button type="button" onClick={() => act.remove(m.id)} className="opacity-60 hover:text-red-600 md:opacity-0 md:group-hover:opacity-100">Delete</button>}
          </div>
        </div>
      </Fragment>
    );
    const q = m.replyTo;
    return (
      <Fragment key={m.id}>
        {newDay && <div className="my-3 flex items-center gap-3 text-xs font-medium text-slate-400"><span className="h-px flex-1 bg-slate-200" />{dayLabel(m.at)}<span className="h-px flex-1 bg-slate-200" /></div>}
        <div id={`m-${m.id}`} className={`group flex gap-2 ${mine ? "flex-row-reverse" : ""} ${grouped && !q ? "mt-0.5" : "mt-3"} ${flashing}`}>
          {!mine && <div className="w-8 shrink-0">{(!grouped || q) && <Avatar id={m.userId} name={m.userName} size={32} />}</div>}
          <div className={`flex min-w-0 max-w-[80%] flex-col md:max-w-[65%] ${mine ? "items-end" : "items-start"}`}>
            {(!grouped || q) && <div className={`mb-0.5 px-1 text-xs text-slate-500 ${mine ? "text-right" : ""}`}>{!mine && <b className="font-semibold text-slate-700">{m.userName} </b>}{clock(m.at)}</div>}
            {q && (
              <button type="button" onClick={() => act.jump(q.id)} aria-label={`Replying to ${q.userName}. Go to that message.`}
                className={`mb-1 max-w-full rounded-xl border-l-4 border-violet-400 bg-slate-100 px-3 py-1.5 text-left text-[13px] leading-snug ${mine ? "self-end" : "self-start"}`}>
                <span className="block text-xs font-semibold text-violet-700">↩ {q.userId === me.id ? "You" : q.userName}</span>
                <span className="line-clamp-2 break-words text-slate-600">{q.deleted ? <i>Message deleted</i> : q.body}</span>
              </button>
            )}
            <Pressable onLong={open} className={`flex max-w-full flex-col ${mine ? "items-end" : "items-start"}`}>
            {photos.length > 0 && (
              <div className={`mb-1 grid gap-1 ${photos.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                {photos.map((src, pi) => (
                  <button key={pi} type="button" onClick={() => !m.state && served[pi] && act.view(served[pi])} className="overflow-hidden rounded-2xl bg-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="Photo" loading="lazy" draggable={false} className={`${photos.length === 1 ? "max-h-72 w-auto" : "h-32 w-32 object-cover md:h-40 md:w-40"} transition-opacity duration-300 ${m.state === "sending" ? "opacity-60" : ""}`} />
                  </button>
                ))}
              </div>
            )}
            {others.map((f) => <a key={f.id} href={`/api/messages/file/${f.id}?download`} className="mb-1 rounded-xl bg-white px-3 py-2 text-sm text-violet-700 shadow-sm">📎 {f.name}</a>)}
            {m.body && isGif(m.body) && (
              <a href={m.body.trim()} target="_blank" rel="noopener noreferrer" draggable={false} className={`overflow-hidden rounded-2xl bg-slate-200 ${m.state === "sending" ? "opacity-60" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.body.trim()} alt="GIF" loading="lazy" draggable={false} className="max-h-60 w-auto max-w-full" />
              </a>
            )}
            {m.body && !isGif(m.body) && (
              <div className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[15px] leading-snug ${mine ? "bg-violet-600 text-white" : "bg-white text-slate-900 shadow-sm ring-1 ring-slate-100"} transition-opacity duration-300 ${m.state === "sending" ? "opacity-70" : ""}`}>
                <Linkified text={m.body} meName={mine ? undefined : me.name} />
              </div>
            )}
            </Pressable>
            {m.edited && !m.state && <div className="px-1 text-[11px] text-slate-400">(edited)</div>}
            {chips}
            {m.state === "sending" && <Late ms={1500}><div className="px-1 text-[11px] text-slate-400">Sending…</div></Late>}
            {m.state === "failed" && <button type="button" onClick={() => m.retry?.()} className="px-1 text-[11px] font-medium text-red-600">Not sent. Tap to try again</button>}
          </div>
          {hoverTools}
        </div>
      </Fragment>
    );
});

/**
 * The last messages of conversations opened since the app loaded, so switching back to one shows them the instant it's
 * tapped (loading.tsx) while the server sends the latest. Like Slack, it never waits on a blank screen.
 */
const recent = new Map<string, { title: string; avatarId: string; channel: boolean; sub: string; msgs: Local[]; meId: string; meName: string }>();
const noop: RowActions = { sheet: () => {}, react: () => {}, who: () => {}, reply: () => {}, remove: () => {}, view: () => {}, jump: () => {} };

/** Shown the moment a conversation is tapped, until it opens: its name, and its messages if it was opened before. */
export function ConversationPlaceholder({ id }: { id?: string }) {
  const shell = useShell();
  const scroller = useRef<HTMLDivElement>(null);
  const seen = id ? recent.get(id) : undefined;
  const sum = shell.channels.find((c) => c.id === id);
  const title = sum?.title ?? seen?.title ?? "";
  const isChannel = sum ? sum.kind === "channel" : seen?.channel ?? true;
  useLayoutEffect(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; }, [id]);
  return (
    <div className="relative flex h-full min-h-0 flex-col" aria-busy="true">
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-2 py-2 md:px-4">
        <Link href="/messages" className="rounded-full px-2 py-1 text-2xl leading-none text-violet-700 md:hidden" aria-label="Back to all messages">‹</Link>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {title ? <Avatar id={sum?.otherId ?? seen?.avatarId ?? id ?? ""} name={title} size={34} channel={isChannel} /> : <span className="h-[34px] w-[34px] shrink-0 rounded-full bg-slate-200" />}
          <span className="min-w-0">
            {title ? <span className="block truncate font-semibold text-slate-900">{title}</span> : <span className="block h-4 w-32 rounded bg-slate-200" />}
            <span className="block truncate text-xs text-slate-500">{seen?.sub || "\u00a0"}</span>
          </span>
        </div>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="px-3 py-3 md:px-6">
          {seen ? seen.msgs.map((m, i) => <MessageRow key={m.k ?? m.id} m={m} prev={seen.msgs[i - 1]} meId={seen.meId} meName={seen.meName} isManager={false} flash={false} act={noop} />)
            : <div className="animate-pulse space-y-4 pt-6">
                {[60, 40, 75, 50, 35].map((w, i) => (
                  <div key={i} className={`flex gap-2 ${i % 3 === 2 ? "flex-row-reverse" : ""}`}>
                    {i % 3 !== 2 && <span className="h-8 w-8 shrink-0 rounded-full bg-slate-200" />}
                    <span className="h-9 rounded-2xl bg-slate-200" style={{ width: `${w}%` }} />
                  </div>
                ))}
              </div>}
        </div>
      </div>
      <div className="border-t border-slate-200 bg-white px-2 pb-2 pt-2 md:px-4">
        <div className="flex items-end gap-2">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xl">📷</span>
          <span className="flex h-10 shrink-0 items-center justify-center rounded-full bg-slate-100 px-2.5 text-xs font-bold text-slate-700">GIF</span>
          <span className="h-10 flex-1 rounded-2xl border border-slate-300 px-3.5 py-2 text-base text-slate-400">Message</span>
          <span className="h-10 shrink-0 rounded-full bg-slate-300 px-4 py-2 font-medium text-white">Send</span>
        </div>
      </div>
    </div>
  );
}

/** One conversation: messages (newest at the bottom), live updates, photos and the message box. */
export function Conversation({ channel, me, initial, more: initialMore, loadedAt, canManage, isManager, people, blocked: initialBlocked = [] }: {
  channel: ConvChannel; me: { id: string; name: string }; initial: ChatMsg[]; more: boolean; loadedAt: string; canManage: boolean; isManager: boolean; people: Person[]; blocked?: string[];
}) {
  const router = useRouter();
  const shell = useShell();
  const meId = me.id;
  // Sends whose message the live check already put on screen (so the send's own answer doesn't add it twice).
  const sentEarly = useRef(new Set<string>());
  // Phone copies of sent photos stay on screen (see MessageRow); free them when leaving the conversation.
  const blobs = useRef<string[]>([]);
  useEffect(() => () => blobs.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const [msgs, setMsgs] = useState<Local[]>(initial);
  const [more, setMore] = useState(initialMore);
  const [loadingOld, setLoadingOld] = useState(false);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [err, setErr] = useState("");
  const [newBelow, setNewBelow] = useState(0);
  const [details, setDetails] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string[]>(initialBlocked);
  const [notice, setNotice] = useState("");
  const [gifOpen, setGifOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<Local | null>(null);
  const [editing, setEditing] = useState<Local | null>(null);
  const [sheet, setSheet] = useState<{ id: string; grid?: boolean } | null>(null);
  const [who, setWho] = useState<{ id: string; emoji: string } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const after = useRef(new Date(new Date(loadedAt).getTime() - 10_000).toISOString());
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const keepOffset = useRef<number | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Merge new and changed (deleted) messages from the live check.
  // The live check sends back anything that changed in the last few seconds, often the same messages again: keep the
  // ones already on screen as they are, so nothing redraws (or flickers) unless it really changed.
  const merge = useCallback((incoming: ChatMsg[]) => {
    if (!incoming.length) return;
    setMsgs((cur) => {
      const byId = new Map(cur.map((m) => [m.id, m]));
      let added = 0, changed = false;
      for (const m of incoming) {
        const had = byId.get(m.id);
        if (had && !had.state && sameMsg(had, m)) continue;
        if (!had && m.deleted) continue;
        if (!had) {
          // My own message the live check found before the send finished: swap it in for the "sending" copy.
          const pending = m.userId === meId ? [...byId.values()].find((x) => x.state === "sending" && x.body === m.body && (x.replyTo?.id ?? null) === (m.replyTo?.id ?? null)) : undefined;
          if (pending) { byId.delete(pending.id); sentEarly.current.add(pending.id); byId.set(m.id, { ...m, k: pending.id, previews: pending.previews }); changed = true; continue; }
          added++;
        }
        byId.set(m.id, had ? { ...m, k: had.k, previews: had.previews } : m);
        changed = true;
      }
      if (!changed) return cur;
      if (added && !atBottom.current) setNewBelow((n) => n + added);
      return [...byId.values()].sort(byTime);
    });
  }, [meId]);

  useEffect(() => shell.watch({
    channelId: channel.id,
    after: () => after.current,
    looking: () => !document.hidden && document.hasFocus() && Date.now() - lastInput < IDLE_MS,
    onMessages: (m, now) => { merge(m); after.current = new Date(new Date(now).getTime() - 10_000).toISOString(); },
    onGone: () => router.push("/messages"),
  }), [shell, channel.id, merge, router]);

  // Stay at the newest message unless they've scrolled up to read.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (keepOffset.current != null) { el.scrollTop = el.scrollHeight - keepOffset.current; keepOffset.current = null; return; }
    if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);
  // Photos and GIFs finish loading after the first draw: keep the newest message in view as they grow.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { if (atBottom.current) el.scrollTop = el.scrollHeight; });
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);
  const onScroll = () => {
    const el = scroller.current!;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom.current && newBelow) setNewBelow(0);
  };
  const toBottom = () => { const el = scroller.current!; el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); setNewBelow(0); };

  const loadOlder = async () => {
    const first = msgs.find((m) => !m.state);
    if (!first) return;
    setLoadingOld(true);
    try {
      const r = await getJson<{ messages: ChatMsg[]; more: boolean }>(`/api/messages/history?c=${channel.id}&before=${encodeURIComponent(first.at)}`);
      keepOffset.current = scroller.current!.scrollHeight - scroller.current!.scrollTop;
      setMsgs((cur) => [...r.messages.filter((m) => !cur.some((c) => c.id === m.id)), ...cur]);
      setMore(r.more);
    } catch (e) { setErr((e as Error).message); } finally { setLoadingOld(false); }
  };

  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    setErr("");
    setPreparing(true);
    try {
      const shrunk = await Promise.all([...list].map(shrinkImage));
      setFiles((cur) => {
        const next = [...cur, ...shrunk.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, MAX_FILES);
        if (cur.length + shrunk.length > MAX_FILES) setErr(`Up to ${MAX_FILES} photos at a time.`);
        return next;
      });
    } finally { setPreparing(false); if (fileInput.current) fileInput.current.value = ""; }
  };

  const send = async (gifUrl?: string) => {
    if (editing && !gifUrl) return void saveEdit();
    const body = gifUrl ?? text.trim();
    if ((!body && !files.length) || preparing) return;
    if (files.reduce((n, f) => n + f.file.size, 0) > MAX_UPLOAD) { setErr("Those photos are too big to send together. Send fewer at a time."); return; }
    const tempId = `tmp-${Date.now()}`;
    const picked = gifUrl ? [] : files;
    const quoting = replyTo && !replyTo.state ? replyTo : null;
    const replyPreview: ChatReplyTo | null = quoting ? { id: quoting.id, userId: quoting.userId, userName: quoting.userName, body: snippet(quoting).slice(0, 200), deleted: false } : null;
    const local: Local = { id: tempId, userId: me.id, userName: me.name, body, at: new Date().toISOString(), deleted: false, files: [], state: "sending", previews: picked.map((f) => f.url), replyTo: replyPreview };
    const attempt = async () => {
      setMsgs((cur) => cur.map((m) => (m.id === tempId ? { ...m, state: "sending" } : m)));
      const fd = new FormData();
      fd.set("channelId", channel.id); fd.set("body", body);
      if (quoting) fd.set("replyToId", quoting.id);
      picked.forEach((f) => fd.append("files", f.file, f.file.name));
      try {
        const r = await getJson<{ message: ChatMsg }>("/api/messages/send", { method: "POST", body: fd });
        setMsgs((cur) => {
          const have = cur.find((m) => m.id === r.message.id);
          const rest = cur.filter((m) => m.id !== tempId && m.id !== r.message.id);
          return [...rest, have && sameMsg(have, r.message) ? have : { ...r.message, k: tempId, previews: local.previews }].sort(byTime);
        });
        sentEarly.current.delete(tempId);
        shell.pollNow();
      } catch (e) {
        if (sentEarly.current.has(tempId)) return; // it did arrive; only the answer got lost
        setErr((e as Error).message);
        setMsgs((cur) => cur.map((m) => (m.id === tempId ? { ...m, state: "failed" } : m)));
      }
    };
    local.retry = attempt;
    blobs.current.push(...(local.previews ?? []));
    atBottom.current = true;
    setMsgs((cur) => [...cur, local]);
    if (gifUrl) setGifOpen(false); else { setText(""); setFiles([]); box.current?.focus({ preventScroll: true }); }
    setReplyTo(null);
    setErr("");
    await attempt();
  };

  const remove = async (id: string) => {
    setSheet(null);
    try {
      await getJson("/api/messages/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      setMsgs((cur) => cur.map((m) => (m.id === id ? { ...m, deleted: true, body: "", files: [], card: null } : m)));
    } catch (e) { setErr((e as Error).message); }
  };

  // Emoji reactions: show the change right away, then keep what the server says.
  const react = async (id: string, emoji: string) => {
    setSheet(null);
    rememberEmoji(emoji);
    const toggle = (list: ChatReactionGroup[] = []) => {
      const g = list.find((x) => x.emoji === emoji);
      if (!g) return [...list, { emoji, users: [{ id: me.id, name: me.name }] }];
      const mine = g.users.some((u) => u.id === me.id);
      const users = mine ? g.users.filter((u) => u.id !== me.id) : [...g.users, { id: me.id, name: me.name }];
      return users.length ? list.map((x) => (x.emoji === emoji ? { ...x, users } : x)) : list.filter((x) => x.emoji !== emoji);
    };
    const before = msgs.find((m) => m.id === id)?.reactions ?? [];
    const next = toggle(before);
    const on = next.some((g) => g.emoji === emoji && g.users.some((u) => u.id === me.id));
    setMsgs((cur) => cur.map((m) => (m.id === id ? { ...m, reactions: next } : m)));
    try {
      const r = await getJson<{ reactions: ChatReactionGroup[] }>("/api/messages/react", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, emoji, on }) });
      setMsgs((cur) => cur.map((m) => (m.id === id ? { ...m, reactions: r.reactions } : m)));
    } catch (e) {
      setErr((e as Error).message);
      setMsgs((cur) => cur.map((m) => (m.id === id ? { ...m, reactions: before } : m)));
    }
  };
  // Edit your own message: the text goes back in the box, Send becomes Save.
  const startEdit = (m: Local) => { setSheet(null); setReplyTo(null); setGifOpen(false); setEditing(m); setText(m.body); requestAnimationFrame(() => { const el = box.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }); };
  const cancelEdit = () => { setEditing(null); setText(""); };
  const saveEdit = async () => {
    const m = editing;
    if (!m) return;
    const body = text.trim();
    if (body === m.body.trim()) { cancelEdit(); return; }
    setMsgs((cur) => cur.map((x) => (x.id === m.id ? { ...x, body, edited: true } : x)));
    setEditing(null); setText(""); setErr("");
    try {
      const r = await getJson<{ message: ChatMsg }>("/api/messages/edit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: m.id, body }) });
      // Replies quoting it show the new text too.
      setMsgs((cur) => cur.map((x) => (x.id === m.id ? { ...r.message, k: x.k, previews: x.previews } : x.replyTo?.id === m.id ? { ...x, replyTo: { ...x.replyTo, body: r.message.body.slice(0, 200) } } : x)));
    } catch (e) {
      setErr((e as Error).message);
      setMsgs((cur) => cur.map((x) => (x.id === m.id ? m : x)));
    }
  };
  const startReply = (m: Local) => { setSheet(null); cancelEditIfAny(); setReplyTo(m); requestAnimationFrame(() => box.current?.focus()); };
  function cancelEditIfAny() { if (editing) { setEditing(null); setText(""); } }
  const copy = async (m: Local) => {
    setSheet(null);
    try { await navigator.clipboard.writeText(m.body); setNotice("Copied."); } catch { setErr("Couldn't copy on this device."); }
  };
  // Tap the quote on a reply to jump up to the original (and flash it).
  const jumpTo = (id: string) => {
    const el = document.getElementById(`m-${id}`);
    if (!el) { setNotice("That message is further back. Tap \u201cLoad earlier messages\u201d to find it."); return; }
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlash(id); setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
  };

  // Grow the box with the text, up to about 6 lines.
  useLayoutEffect(() => { const el = box.current; if (el) { el.style.height = "auto"; if (text) el.style.height = `${Math.min(el.scrollHeight, 150)}px`; } }, [text]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && editing) { e.preventDefault(); cancelEdit(); return; }
    if ((e.key === "Enter" || e.key === "Tab") && mention.list.length) { e.preventDefault(); mention.pick(mention.list[0].name); return; }
    // Enter sends on a keyboard; on a phone Enter is a new line and the Send button sends.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !matchMedia("(pointer: coarse)").matches) { e.preventDefault(); void send(); }
  };

  const mention = useMentions(text, box, (channel.team || !channel.members.length ? people : channel.members).filter((p) => p.id !== me.id), setText, channel.kind === "channel");
  const starred = !!shell.channels.find((c) => c.id === channel.id)?.starred;

  const shown = useMemo(() => msgs.filter((m) => !m.deleted && !blocked.includes(m.userId)), [msgs, blocked]);
  const hiddenCount = useMemo(() => msgs.filter((m) => !m.deleted && blocked.includes(m.userId)).length, [msgs, blocked]);

  // The message rows get one handler object that never changes, so they don't redraw when the conversation does.
  const latest = useRef<RowActions>(null!);
  latest.current = { sheet: setSheet, react: (id, e) => void react(id, e), who: setWho, reply: startReply, remove: (id) => void remove(id), view: setViewer, jump: jumpTo };
  const act = useMemo<RowActions>(() => ({
    sheet: (v) => latest.current.sheet(v), react: (id, e) => latest.current.react(id, e), who: (v) => latest.current.who(v),
    reply: (m) => latest.current.reply(m), remove: (id) => latest.current.remove(id), view: (src) => latest.current.view(src), jump: (id) => latest.current.jump(id),
  }), []);

  // Report a message to the managers, or block (hide) everything from its sender, for you only.
  const report = async (m: Local) => {
    setSheet(null);
    const reason = window.prompt(`Report this message from ${m.userName}? Add a reason (optional):`, "");
    if (reason === null) return;
    try {
      await getJson("/api/messages/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: m.id, reason }) });
      setNotice("Thanks. A manager will review this message.");
    } catch (e) { setErr((e as Error).message); }
  };
  const block = async (userId: string, name: string, on: boolean) => {
    setSheet(null);
    if (on && !window.confirm(`Block ${name}? You won't see their messages or get notifications from them. They won't be told. You can unblock them in My account.`)) return;
    try {
      await getJson("/api/messages/block", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, block: on }) });
      setBlocked((cur) => (on ? [...new Set([...cur, userId])] : cur.filter((id) => id !== userId)));
      setNotice(on ? `${name} is blocked.` : `${name} is unblocked.`);
    } catch (e) { setErr((e as Error).message); }
  };
  // Remember the newest messages for an instant redraw the next time this conversation is opened.
  useEffect(() => {
    recent.set(channel.id, { title: channel.title, channel: channel.kind === "channel", sub: channel.description || subtitle,
      avatarId: channel.kind === "dm" ? (channel.members.find((p) => p.id !== me.id)?.id ?? channel.id) : channel.id,
      msgs: shown.filter((m) => !m.state).slice(-30), meId: me.id, meName: me.name });
  });
  const subtitle = channel.kind === "dm" ? (channel.members.length > 2 ? `${channel.members.length} people` : "Direct message")
    : channel.team ? "Everyone on the team" : `🔒 Private · ${channel.memberCount} ${channel.memberCount === 1 ? "person" : "people"}`;

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-2 py-2 md:px-4">
        <Link href="/messages" className="rounded-full px-2 py-1 text-2xl leading-none text-violet-700 md:hidden" aria-label="Back to all messages">‹</Link>
        <button type="button" onClick={() => setDetails(true)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <Avatar id={channel.kind === "dm" ? (channel.members.find((m) => m.id !== me.id)?.id ?? channel.id) : channel.id} name={channel.title} size={34} channel={channel.kind === "channel"} />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-slate-900">{channel.title}{channel.muted && <span className="ml-1 text-xs">🔕</span>}</span>
            <span className="block truncate text-xs text-slate-500">{channel.description || subtitle}</span>
          </span>
        </button>
        <button type="button" onClick={() => void shell.setStarred(channel.id, !starred)} aria-pressed={starred} aria-label={starred ? "Remove from Starred" : "Star this conversation"}
          title={starred ? "Starred" : "Star"} className="rounded-full p-2 text-slate-400 aria-pressed:text-amber-500"><StarIcon filled={starred} className="h-5 w-5" /></button>
        <button type="button" onClick={() => setDetails(true)} className="rounded-full px-2 py-1 text-xl text-slate-500" aria-label="Conversation details">ⓘ</button>
      </div>

      <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
       <div className="px-3 py-3 md:px-6">
        {notice && <div className="mb-3 rounded-xl bg-green-50 px-3 py-2 text-center text-sm text-green-900" role="status">{notice} <button type="button" onClick={() => setNotice("")} className="ml-1 text-green-700 underline">OK</button></div>}
        {hiddenCount > 0 && <div className="mb-3 text-center text-xs text-slate-400">{hiddenCount} {hiddenCount === 1 ? "message" : "messages"} from people you blocked {hiddenCount === 1 ? "is" : "are"} hidden. <Link href="/account#blocked" className="underline">Manage</Link></div>}
        {more && <div className="mb-3 text-center"><button type="button" onClick={loadOlder} disabled={loadingOld} className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs text-slate-600">{loadingOld ? "Loading…" : "Load earlier messages"}</button></div>}
        {!shown.length && !more && (
          <div className="mt-10 text-center text-sm text-slate-500">
            <div className="text-4xl">👋</div>
            <p className="mt-2">{channel.kind === "dm" ? `This is the start of your conversation with ${channel.title}.` : `This is the start of #${channel.name}.`}</p>
          </div>
        )}
        {shown.map((m, i) => (
          <MessageRow key={m.k ?? m.id} m={m} prev={shown[i - 1]} meId={me.id} meName={me.name} isManager={isManager} flash={flash === m.id} act={act} />
        ))}
       </div>
      </div>

      {newBelow > 0 && (
        <button type="button" onClick={toBottom} className="absolute bottom-20 left-1/2 z-10 -translate-x-1/2 rounded-full bg-violet-700 px-4 py-1.5 text-sm text-white shadow-lg">
          {newBelow} new {newBelow === 1 ? "message" : "messages"} ↓
        </button>
      )}

      {gifOpen && <GifPicker onPick={(url) => void send(url)} onClose={() => setGifOpen(false)} />}
      <div className="border-t border-slate-200 bg-white px-2 pb-2 pt-2 md:px-4">
        {err && <div className="mb-1 px-2 text-xs text-red-600">{err}</div>}
        {editing && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border-l-4 border-amber-400 bg-amber-50 py-1.5 pl-3 pr-1" role="status">
            <div className="min-w-0 flex-1 text-[13px] leading-snug">
              <div className="text-xs font-semibold text-amber-800">✏️ Editing message</div>
              <div className="truncate text-slate-600">Change the text, then tap Save.</div>
            </div>
            <button type="button" onClick={cancelEdit} aria-label="Cancel editing" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-amber-100">✕</button>
          </div>
        )}
        {replyTo && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border-l-4 border-violet-400 bg-slate-100 py-1.5 pl-3 pr-1" role="status">
            <div className="min-w-0 flex-1 text-[13px] leading-snug">
              <div className="text-xs font-semibold text-violet-700">Replying to {replyTo.userId === me.id ? "yourself" : replyTo.userName}</div>
              <div className="truncate text-slate-600">{snippet(replyTo)}</div>
            </div>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200">✕</button>
          </div>
        )}
        {mention.list.length > 0 && (
          <div className="mb-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg" role="listbox" aria-label="Mention someone">
            {mention.list.map((p) => (
              <button key={p.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => mention.pick(p.name)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50">
                {p.id.startsWith("@") ? <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 font-bold text-slate-600">@</span> : <Avatar id={p.id} name={p.name} size={28} />}
                <span className="font-medium text-slate-900">{p.id.startsWith("@") ? `@${p.name}` : p.name}</span>
                {p.id === "@here" && <span className="text-xs text-slate-500">Alerts everyone in this channel</span>}
              </button>
            ))}
          </div>
        )}
        {(files.length > 0 || preparing) && (
          <div className="mb-2 flex gap-2 overflow-x-auto px-1">
            {files.map((f, i) => (
              <div key={f.url} className="relative shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt="" className="h-16 w-16 rounded-xl object-cover" />
                <button type="button" aria-label="Remove photo" onClick={() => { URL.revokeObjectURL(f.url); setFiles((cur) => cur.filter((_, j) => j !== i)); }}
                  className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs text-white">✕</button>
              </div>
            ))}
            {preparing && <div className="flex h-16 items-center px-2 text-xs text-slate-500">Preparing photos…</div>}
          </div>
        )}
        <div className="flex items-end gap-2">
          <button type="button" onClick={() => fileInput.current?.click()} disabled={!!editing} aria-label="Add photos" className="disabled:opacity-40 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xl">📷</button>
          <button type="button" onClick={() => setGifOpen((o) => !o)} disabled={!!editing} aria-label="Send a GIF" aria-pressed={gifOpen}
            className="disabled:opacity-40 flex h-10 shrink-0 items-center justify-center rounded-full bg-slate-100 px-2.5 text-xs font-bold text-slate-700 aria-pressed:bg-violet-100 aria-pressed:text-violet-800">GIF</button>
          <input ref={fileInput} type="file" accept="image/*" multiple data-shrunk="1" className="hidden" onChange={(e) => void pick(e.target.files)} />
          <textarea ref={box} rows={1} value={text} onChange={(e) => { setText(e.target.value); mention.track(); }} onKeyDown={onKey} onKeyUp={mention.track} onClick={mention.track} maxLength={4000}
            onPaste={(e) => { const imgs = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/")); if (imgs.length) { e.preventDefault(); const dt = new DataTransfer(); imgs.forEach((f) => dt.items.add(f)); void pick(dt.files); } }}
            placeholder="Message"
            className="max-h-[150px] min-h-10 flex-1 resize-none rounded-2xl border border-slate-300 px-3.5 py-2 text-base leading-snug focus:border-violet-500 focus:outline-none" />
          {/* Keeps the keyboard up on a phone when Send is tapped (it used to drop and pop back up after every message). */}
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => void send()} disabled={editing ? !text.trim() && !editing.files.length : (!text.trim() && !files.length) || preparing}
            className="h-10 shrink-0 rounded-full bg-violet-700 px-4 font-medium text-white disabled:bg-slate-300">{editing ? "Save" : "Send"}</button>
        </div>
      </div>

      {viewer && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-black/95" role="dialog" aria-modal="true" aria-label="Photo">
          <div className="flex justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <a href={`${viewer}?download`} className="rounded-full bg-white/15 px-4 py-1.5 text-sm text-white">Save</a>
            <button type="button" onClick={() => setViewer(null)} className="rounded-full bg-white/15 px-4 py-1.5 text-sm text-white">Close</button>
          </div>
          <button type="button" onClick={() => setViewer(null)} className="flex min-h-0 flex-1 items-center justify-center p-2" aria-label="Close photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={viewer} alt="Photo" className="max-h-full max-w-full object-contain" />
          </button>
        </div>
      )}
      {sheet && (() => {
        const m = msgs.find((x) => x.id === sheet.id);
        if (!m) return null;
        const mine = m.userId === me.id;
        const text = !m.card && m.body && !isGif(m.body);
        const actions: MenuAction[] = [
          { label: "Reply", icon: <ReplyIcon />, onClick: () => startReply(m), tile: true },
          ...(text ? [{ label: "Copy", icon: <CopyIcon />, onClick: () => void copy(m), tile: true }] : []),
          ...(text && mine ? [{ label: "Edit message", icon: "✏️", onClick: () => startEdit(m) }] : []),
          ...((m.reactions?.length ?? 0) > 0 ? [{ label: "See who reacted", icon: "👀", onClick: () => { setSheet(null); setWho({ id: m.id, emoji: m.reactions![0].emoji }); } }] : []),
          ...(!mine && !m.card ? [{ label: "Report message", icon: "🚩", onClick: () => void report(m) }, { label: `Block ${m.userName.split(" ")[0]}`, icon: "🚫", onClick: () => void block(m.userId, m.userName, true) }] : []),
          ...(mine || isManager ? [{ label: "Delete message", icon: "🗑", onClick: () => void remove(m.id), danger: true }] : []),
        ];
        return <MessageMenu key={`${m.id}-${sheet.grid ? 1 : 0}`} preview={`${mine ? "You" : m.userName}: ${snippet(m)}`.slice(0, 160)} startWithGrid={sheet.grid}
          mineEmojis={(m.reactions ?? []).filter((g) => g.users.some((u) => u.id === me.id)).map((g) => g.emoji)}
          onReact={(e) => void react(m.id, e)} actions={actions} onClose={() => setSheet(null)} />;
      })()}
      {who && (() => {
        const m = msgs.find((x) => x.id === who.id);
        return m?.reactions?.length ? <WhoReacted reactions={m.reactions} first={who.emoji} meId={me.id} onClose={() => setWho(null)} /> : null;
      })()}
      {details && <ChannelDetails channel={channel} me={me} people={people} canManage={canManage} onClose={() => setDetails(false)} />}
    </div>
  );
}

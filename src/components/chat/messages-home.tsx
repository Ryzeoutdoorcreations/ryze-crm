"use client";
/**
 * The left side of Messages (the whole screen on a phone), laid out like Slack's mobile app (David, 2026-12-01):
 * quick tiles (Catch up, Mentions, DMs), folding sections (Unread DMs, Mentions, Starred, Channels, Direct messages),
 * a + button for a new message or channel, and tabs at the bottom: Home, DMs, Activity and Search.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ActivityItem, ChatSummary } from "@/lib/chat";
import { Avatar, getJson, shortTime } from "./util";
import { AtIcon, BellIcon, CatchUpIcon, CheckIcon, ChevronIcon, DmIcon, HashIcon, HomeIcon, LockIcon, PlusIcon, SearchIcon, StarIcon } from "./icons";

export type View = "home" | "dms" | "activity" | "search" | "catchup";

const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch {} },
};

/** Which tab is open; kept while moving between conversations, and remembered on this device. */
export function useView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>("home");
  useEffect(() => { const v = store.get("ryze:chat:view"); if (v === "dms" || v === "activity") setView(v); }, []);
  const set = useCallback((v: View) => { setView(v); if (v !== "catchup" && v !== "search") store.set("ryze:chat:view", v); }, []);
  return [view, set];
}

const live = (c: ChatSummary) => c.unread > 0 && !c.muted;

export function MessagesSidebar({ channels, activeId, canCreate, view, setView, onReadAll, onActivity, children }: {
  channels: ChatSummary[]; activeId?: string; canCreate: boolean; view: View; setView: (v: View) => void;
  onReadAll: () => Promise<void>; onActivity: number; children?: React.ReactNode;
}) {
  const unreadDms = channels.filter((c) => c.kind === "dm" && live(c));
  const mentionCount = channels.reduce((n, c) => n + c.mentions, 0);
  const newCount = channels.reduce((n, c) => n + (c.muted ? 0 : c.unread), 0);
  const [activityFilter, setActivityFilter] = useState<"all" | "mentions" | "dms">("all");
  const dots = { home: channels.some((c) => c.kind === "channel" && live(c)), dms: unreadDms.length > 0, activity: mentionCount > 0 || unreadDms.length > 0 };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <Header view={view} setView={setView} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-36">
        {view === "home" && (
          <>
            <div className="flex gap-2 overflow-x-auto border-b border-slate-200 px-3 py-3 [scrollbar-width:none]">
              <Tile icon={<CatchUpIcon />} label="Catch up" sub={newCount ? `${newCount > 99 ? "99+" : newCount} new` : "All read"} dot={newCount > 0} onClick={() => setView("catchup")} />
              <Tile icon={<AtIcon />} label="Mentions" sub={mentionCount ? `${mentionCount} new` : "None new"} dot={mentionCount > 0} onClick={() => { setActivityFilter("mentions"); setView("activity"); }} />
              <Tile icon={<DmIcon />} label="DMs" sub={unreadDms.length ? `${unreadDms.length} unread` : "All read"} dot={unreadDms.length > 0} onClick={() => setView("dms")} />
            </div>
            <HomeSections channels={channels} activeId={activeId} canCreate={canCreate} />
            {children}
          </>
        )}
        {view === "dms" && <DmList channels={channels} activeId={activeId} />}
        {view === "catchup" && <CatchUp channels={channels} activeId={activeId} onReadAll={onReadAll} onDone={() => setView("home")} />}
        {view === "activity" && <Activity filter={activityFilter} setFilter={setActivityFilter} refresh={onActivity} activeId={activeId} />}
        {view === "search" && <Search channels={channels} activeId={activeId} />}
      </div>

      {(view === "home" || view === "dms") && <NewButton canCreate={canCreate} />}
      <nav aria-label="Messages" className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end gap-2 px-3 pb-3 pt-6">
        <div className="pointer-events-auto flex flex-1 rounded-full border border-slate-200 bg-white p-1 shadow-lg">
          <TabButton label="Home" icon={<HomeIcon />} on={view === "home" || view === "catchup"} dot={dots.home} onClick={() => setView("home")} />
          <TabButton label="DMs" icon={<DmIcon />} on={view === "dms"} dot={dots.dms} onClick={() => setView("dms")} />
          <TabButton label="Activity" icon={<BellIcon />} on={view === "activity"} dot={dots.activity} onClick={() => { setActivityFilter("all"); setView("activity"); }} />
        </div>
        <button type="button" onClick={() => setView("search")} aria-label="Search messages" aria-pressed={view === "search"}
          className="pointer-events-auto flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-lg aria-pressed:bg-violet-100 aria-pressed:text-violet-800">
          <SearchIcon className="h-6 w-6" />
        </button>
      </nav>
    </div>
  );
}

function Header({ view, setView }: { view: View; setView: (v: View) => void }) {
  const title = { home: "Ryze Outdoor Creations", dms: "Direct messages", activity: "Activity", search: "Search", catchup: "Catch up" }[view];
  return (
    // Always Ryze purple, in light and dark mode (gradient colors don't flip, so they're set here).
    <div className="flex items-center gap-3 px-4 py-2.5 text-white" style={{ background: "linear-gradient(90deg, #2e1065, #5b21b6)" }}>
      {view === "catchup" ? (
        <button type="button" onClick={() => setView("home")} className="-ml-1 rounded-full px-1 text-2xl leading-none" aria-label="Back to home">‹</button>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/icon-192.png" alt="" className="h-8 w-8 shrink-0 rounded-lg bg-white/10 object-cover ring-1 ring-white/20" />
      )}
      <h1 className="min-w-0 flex-1 truncate text-lg font-bold">{title}</h1>
    </div>
  );
}

function Tile({ icon, label, sub, dot, onClick }: { icon: React.ReactNode; label: string; sub: string; dot: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={`flex shrink-0 items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left ${dot ? "border-slate-300 bg-slate-100" : "border-slate-200 bg-white"}`}>
      <span className="relative text-slate-700">{icon}{dot && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-violet-600 ring-2 ring-slate-100" />}</span>
      <span>
        <span className={`block text-[15px] leading-tight ${dot ? "font-bold text-slate-900" : "font-medium text-slate-700"}`}>{label}</span>
        <span className="block text-xs text-slate-500">{sub}</span>
      </span>
    </button>
  );
}

function TabButton({ label, icon, on, dot, onClick }: { label: string; icon: React.ReactNode; on: boolean; dot: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-current={on ? "page" : undefined}
      className={`relative flex flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-medium ${on ? "bg-violet-100 text-violet-800" : "text-slate-500"}`}>
      <span className="relative">{icon}{dot && <span className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-violet-600" />}</span>
      {label}
    </button>
  );
}

function NewButton({ canCreate }: { canCreate: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open && <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="absolute inset-0 z-10 cursor-default bg-black/10" />}
      <div className="absolute bottom-24 right-4 z-10 flex flex-col items-end gap-2">
        {open && (
          <div className="w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white text-sm shadow-xl">
            <Link href="/messages/new" onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-3 text-slate-800 hover:bg-slate-50"><DmIcon /> New message</Link>
            {canCreate && <Link href="/messages/new?tab=channel" onClick={() => setOpen(false)} className="flex items-center gap-3 border-t border-slate-100 px-4 py-3 text-slate-800 hover:bg-slate-50"><HashIcon /> New channel</Link>}
          </div>
        )}
        <button type="button" onClick={() => setOpen((o) => !o)} aria-label="New message or channel" aria-expanded={open}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-violet-700 text-white shadow-xl ring-4 ring-violet-700/20 transition-transform aria-expanded:rotate-45">
          <PlusIcon className="h-7 w-7" />
        </button>
      </div>
    </>
  );
}

/* ---------- Home ---------- */

function useCollapsed() {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  useEffect(() => { try { setClosed(JSON.parse(store.get("ryze:chat:closed") ?? "{}")); } catch {} }, []);
  const toggle = (k: string) => setClosed((c) => { const n = { ...c, [k]: !c[k] }; store.set("ryze:chat:closed", JSON.stringify(n)); return n; });
  return [closed, toggle] as const;
}

function HomeSections({ channels, activeId, canCreate }: { channels: ChatSummary[]; activeId?: string; canCreate: boolean }) {
  const [closed, toggle] = useCollapsed();
  const byName = (a: ChatSummary, b: ChatSummary) => a.title.localeCompare(b.title);
  const unreadDms = channels.filter((c) => c.kind === "dm" && live(c));
  const mentioned = channels.filter((c) => c.kind === "channel" && c.mentions > 0);
  const starred = channels.filter((c) => c.starred).sort(byName);
  const chans = channels.filter((c) => c.kind === "channel" && !c.starred).sort(byName);
  const dms = channels.filter((c) => c.kind === "dm" && !c.starred).slice(0, 15);
  const row = (c: ChatSummary, badge?: number) => <Row key={c.id} c={c} activeId={activeId} badge={badge} />;
  return (
    <div className="pb-2">
      {unreadDms.length > 0 && <Section k="unread" icon={<DmIcon />} label="Unread DMs" closed={closed} toggle={toggle}>{unreadDms.map((c) => row(c, c.unread))}</Section>}
      {mentioned.length > 0 && <Section k="mentions" icon={<AtIcon />} label="Mentions" closed={closed} toggle={toggle}>{mentioned.map((c) => row(c, c.mentions))}</Section>}
      {starred.length > 0 && <Section k="starred" icon={<StarIcon />} label="Starred" closed={closed} toggle={toggle}>{starred.map((c) => row(c, c.kind === "dm" ? c.unread : c.mentions))}</Section>}
      <Section k="channels" icon={<HashIcon />} label="Channels" closed={closed} toggle={toggle}>
        {chans.map((c) => row(c, c.mentions))}
        {!chans.length && !canCreate && <p className="px-4 py-2 text-sm text-slate-500">You haven&apos;t been added to a channel yet.</p>}
        {canCreate && <AddRow href="/messages/new?tab=channel" label="Add channel" />}
      </Section>
      <Section k="dms" icon={<DmIcon />} label="Direct messages" closed={closed} toggle={toggle}>
        {dms.map((c) => row(c, c.unread))}
        <AddRow href="/messages/new" label="Message someone" />
      </Section>
    </div>
  );
}

function Section({ k, icon, label, closed, toggle, children }: { k: string; icon: React.ReactNode; label: string; closed: Record<string, boolean>; toggle: (k: string) => void; children: React.ReactNode }) {
  const shut = !!closed[k];
  return (
    <section className="border-b border-slate-200 py-1.5">
      <button type="button" onClick={() => toggle(k)} aria-expanded={!shut} className="flex w-full items-center gap-3 px-4 py-2.5 text-left">
        <span className="text-slate-600">{icon}</span>
        <span className="flex-1 text-[15px] font-bold text-slate-900">{label}</span>
        <ChevronIcon className={`h-4 w-4 text-slate-400 transition-transform ${shut ? "" : "rotate-90"}`} />
      </button>
      {!shut && children}
    </section>
  );
}

function Row({ c, activeId, badge }: { c: ChatSummary; activeId?: string; badge?: number }) {
  const bold = live(c);
  return (
    <Link href={`/messages/${c.id}`} aria-current={c.id === activeId ? "page" : undefined}
      className="flex items-center gap-3 px-4 py-2 hover:bg-slate-50 aria-[current=page]:bg-violet-50">
      <span className="flex w-6 shrink-0 justify-center text-slate-500">
        {c.kind === "dm" ? <Avatar id={c.otherId ?? c.id} name={c.title} size={24} /> : c.visibility === "private" ? <LockIcon className="h-[18px] w-[18px]" /> : <HashIcon className="h-[18px] w-[18px]" />}
      </span>
      <span className={`min-w-0 flex-1 truncate text-[15px] ${bold ? "font-bold text-slate-900" : "text-slate-600"}`}>{c.title}</span>
      {c.muted && <span className="text-xs" title="Muted">🔕</span>}
      {!!badge && !c.muted && <Badge n={badge} />}
    </Link>
  );
}

const Badge = ({ n }: { n: number }) => <span className="shrink-0 rounded-full bg-violet-600 px-2 py-0.5 text-xs font-semibold text-white">{n > 99 ? "99+" : n}</span>;

function AddRow({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-2 text-[15px] text-slate-500 hover:bg-slate-50">
      <span className="flex w-6 justify-center"><PlusIcon className="h-[18px] w-[18px]" /></span>{label}
    </Link>
  );
}

/* ---------- DMs and Catch up (conversation rows with the last message) ---------- */

function PreviewRow({ c, activeId }: { c: ChatSummary; activeId?: string }) {
  const bold = live(c);
  return (
    <Link href={`/messages/${c.id}`} aria-current={c.id === activeId ? "page" : undefined}
      className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 aria-[current=page]:bg-violet-50">
      {c.kind === "dm" ? <Avatar id={c.otherId ?? c.id} name={c.title} size={42} />
        : <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">{c.visibility === "private" ? <LockIcon /> : <HashIcon />}</span>}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={`truncate ${bold ? "font-bold text-slate-900" : "font-medium text-slate-800"}`}>{c.title}</span>
          <span className="ml-auto shrink-0 text-xs text-slate-400">{shortTime(c.lastAt)}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className={`truncate text-sm ${bold ? "text-slate-800" : "text-slate-500"}`}>{c.lastBy && c.kind === "channel" ? `${c.lastBy}: ` : c.lastBy === "You" ? "You: " : ""}{c.preview}</span>
          {c.muted && <span className="ml-auto shrink-0 text-xs" title="Muted">🔕</span>}
          {c.unread > 0 && !c.muted && <span className="ml-auto"><Badge n={c.unread} /></span>}
        </div>
      </div>
    </Link>
  );
}

function DmList({ channels, activeId }: { channels: ChatSummary[]; activeId?: string }) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const dms = channels.filter((c) => c.kind === "dm" && (!unreadOnly || live(c)));
  return (
    <div>
      <Chips value={unreadOnly ? "unread" : "all"} onChange={(v) => setUnreadOnly(v === "unread")} options={[["all", "All"], ["unread", "Unread"]]} />
      {dms.map((c) => <PreviewRow key={c.id} c={c} activeId={activeId} />)}
      {!dms.length && <Empty icon="💬" text={unreadOnly ? "You're all caught up." : "No direct messages yet."} />}
    </div>
  );
}

function CatchUp({ channels, activeId, onReadAll, onDone }: { channels: ChatSummary[]; activeId?: string; onReadAll: () => Promise<void>; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const rows = channels.filter(live).sort((a, b) => b.mentions - a.mentions || (a.kind === "dm" ? -1 : 0) - (b.kind === "dm" ? -1 : 0) || b.lastAt.localeCompare(a.lastAt));
  return (
    <div>
      {rows.length > 0 && (
        <div className="flex items-center justify-between px-4 py-3">
          <p className="text-sm text-slate-500">{rows.length} {rows.length === 1 ? "conversation has" : "conversations have"} new messages</p>
          <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { await onReadAll(); onDone(); } finally { setBusy(false); } }}
            className="flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1 text-sm text-slate-700 disabled:opacity-50"><CheckIcon className="h-4 w-4" /> Mark all read</button>
        </div>
      )}
      {rows.map((c) => <PreviewRow key={c.id} c={c} activeId={activeId} />)}
      {!rows.length && <Empty icon="✅" text="You're all caught up." />}
    </div>
  );
}

function Chips<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex gap-2 px-4 py-3">
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)} aria-pressed={value === v}
          className="rounded-full border border-slate-300 px-3.5 py-1 text-sm text-slate-700 aria-pressed:border-violet-700 aria-pressed:bg-violet-700 aria-pressed:text-white">{l}</button>
      ))}
    </div>
  );
}

const Empty = ({ icon, text }: { icon: string; text: string }) => (
  <div className="px-6 py-14 text-center text-sm text-slate-500"><div className="text-4xl">{icon}</div><p className="mt-2">{text}</p></div>
);

/* ---------- Activity and Search (single messages) ---------- */

function MessageRow({ m, activeId, words }: { m: ActivityItem; activeId?: string; words?: string[] }) {
  const where = m.channelKind === "dm" ? (m.groupDm ? m.channelTitle : "Direct message") : m.channelTitle;
  return (
    <Link href={`/messages/${m.channelId}`} aria-current={m.channelId === activeId ? "page" : undefined}
      className={`flex gap-3 px-4 py-3 hover:bg-slate-50 aria-[current=page]:bg-violet-50 ${m.unread ? "bg-violet-50/60" : ""}`}>
      <div className="relative"><Avatar id={m.userId} name={m.userName} size={40} />
        {m.mention && <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-violet-600 text-white ring-2 ring-white"><AtIcon className="h-3 w-3" /></span>}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2 text-xs text-slate-500">
          <span className="flex min-w-0 items-center gap-1 truncate">
            {m.channelKind === "channel" && (m.private ? <LockIcon className="h-3 w-3 shrink-0" /> : <HashIcon className="h-3 w-3 shrink-0" />)}
            <span className="truncate">{m.mention ? `Mention in ${m.channelKind === "dm" ? "a DM" : m.channelTitle}` : where}</span>
          </span>
          <span className="ml-auto shrink-0">{shortTime(m.at)}</span>
          {m.unread && <span className="h-2 w-2 shrink-0 self-center rounded-full bg-violet-600" aria-label="Unread" />}
        </div>
        <div className={`truncate ${m.unread ? "font-bold text-slate-900" : "font-semibold text-slate-800"}`}>{m.userName}</div>
        <p className="line-clamp-2 text-sm text-slate-600">{words?.length ? <Highlight text={m.body} words={words} /> : m.body}</p>
      </div>
    </Link>
  );
}

function Highlight({ text, words }: { text: string; words: string[] }) {
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return <>{text.split(re).map((p, i) => (i % 2 ? <mark key={i} className="rounded bg-amber-200 px-0.5 text-slate-900">{p}</mark> : p))}</>;
}

function Activity({ filter, setFilter, refresh, activeId }: { filter: "all" | "mentions" | "dms"; setFilter: (f: "all" | "mentions" | "dms") => void; refresh: number; activeId?: string }) {
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let off = false;
    getJson<{ items: ActivityItem[] }>("/api/messages/activity").then((r) => { if (!off) { setItems(r.items); setErr(""); } }).catch((e) => !off && setErr((e as Error).message));
    return () => { off = true; };
  }, [refresh]);
  const shown = (items ?? []).filter((m) => filter === "all" || (filter === "mentions" ? m.mention : m.channelKind === "dm"));
  return (
    <div>
      <Chips value={filter} onChange={setFilter} options={[["all", "All"], ["mentions", "@ Mentions"], ["dms", "DMs"]]} />
      {err && <p className="px-4 text-sm text-red-600">{err}</p>}
      {!items && !err && <p className="px-4 py-6 text-center text-sm text-slate-500">Loading…</p>}
      <div className="divide-y divide-slate-100">{shown.map((m) => <MessageRow key={m.id} m={m} activeId={activeId} />)}</div>
      {items && !shown.length && <Empty icon="🔔" text={filter === "mentions" ? "No one has @mentioned you in the last 30 days." : "Nothing new in the last 30 days."} />}
    </div>
  );
}

function Search({ channels, activeId }: { channels: ChatSummary[]; activeId?: string }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ActivityItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!matchMedia("(pointer: coarse)").matches) input.current?.focus(); }, []);
  const words = useMemo(() => q.trim().split(/\s+/).filter((w) => w.length > 1), [q]);
  useEffect(() => {
    if (!words.length) { setHits(null); return; }
    let off = false;
    const t = setTimeout(() => {
      setBusy(true);
      getJson<{ items: ActivityItem[] }>(`/api/messages/search?q=${encodeURIComponent(q.trim())}`).then((r) => { if (!off) setHits(r.items); }).catch(() => {}).finally(() => !off && setBusy(false));
    }, 300);
    return () => { off = true; clearTimeout(t); };
  }, [q, words.length]);
  const needle = q.trim().toLowerCase().replace(/^#/, "");
  const convs = needle ? channels.filter((c) => c.title.toLowerCase().includes(needle)).slice(0, 8) : [];
  return (
    <div>
      <div className="sticky top-0 z-[1] bg-white px-4 py-3">
        <label className="flex items-center gap-2 rounded-full border border-slate-300 bg-slate-50 px-4 py-2 focus-within:border-violet-500">
          <SearchIcon className="h-5 w-5 text-slate-400" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} type="search" enterKeyHint="search" placeholder="Search messages, people and channels"
            className="min-w-0 flex-1 bg-transparent text-base outline-none" />
        </label>
      </div>
      {!needle && <Empty icon="🔎" text="Find a message, a person or a channel." />}
      {convs.length > 0 && (
        <div className="pb-2">
          <div className="px-4 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Conversations</div>
          {convs.map((c) => <Row key={c.id} c={c} activeId={activeId} />)}
        </div>
      )}
      {words.length > 0 && (
        <div>
          <div className="px-4 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Messages {busy && "· searching…"}</div>
          <div className="divide-y divide-slate-100">{(hits ?? []).map((m) => <MessageRow key={m.id} m={m} activeId={activeId} words={words} />)}</div>
          {hits && !hits.length && !busy && <p className="px-4 py-4 text-sm text-slate-500">No messages match &ldquo;{q.trim()}&rdquo;.</p>}
        </div>
      )}
    </div>
  );
}

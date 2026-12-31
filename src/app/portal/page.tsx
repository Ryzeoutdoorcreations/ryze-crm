import Link from "next/link";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { phone as fmtPhone, usd } from "@/lib/format";
import { portalCustomerId } from "@/lib/portal";
import { getSession } from "@/lib/auth";
import { loadPortal, PORTAL_STEPS, QUOTE_STATUS, CONTRACT_STATUS, TZ, type PortalData } from "@/lib/portal-view";
import { PublicGallery } from "@/components/photos/public-gallery";
import { PortalYard3D } from "@/components/portal-yard-3d";
import { PergolaShowcase } from "@/components/pergola/pergola-showcase";
import { BbqShowcase } from "@/components/bbq/bbq-showcase";
import { PortalSubmit } from "@/components/portal-submit";
import { PortalAddPhotos, PortalRequestForm } from "@/components/portal-request-form";
import { MAX_REQUEST_PHOTOS } from "@/lib/warranty-photo-limits";
import { requestLinkAction, sendPortalMessageAction, signOutAction } from "./actions";

/*
 * The customer portal (David 2026-12-01). Signed out: the "send me a link" form. Signed in: one page with five tabs,
 * Home / My Design / Documents / Photos / Warranty / Messages (?tab=). Phone first, always light, Ryze purple.
 */

const TABS = { home: "Home", design: "My Design", docs: "Documents", photos: "Photos", warranty: "Warranty", messages: "Messages" } as const;
type Tab = keyof typeof TABS;
const ICONS: Record<Tab, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  design: "M4 20l4-1 11-11-3-3L5 16zM14 7l3 3M3 21h18",
  docs: "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm7 0v5h5M9 13h6M9 17h6",
  photos: "M4 6h3l2-2h6l2 2h3a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zm8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  warranty: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6zm-3.5 9 2.5 2.5 5-5",
  messages: "M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z",
};
const Icon = ({ d, className = "h-6 w-6" }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden><path d={d} /></svg>
);

const longDay = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
const shortDate = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" });
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const card = "rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70";
const btn = "inline-flex items-center justify-center rounded-xl bg-violet-700 px-5 py-3 text-base font-semibold text-white active:bg-violet-800";

type SP = { tab?: string; sent?: string; expired?: string; error?: string; ok?: string; out?: string };

export default async function Portal({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const [customerId, coPhone, coAddress] = await Promise.all([portalCustomerId(), getSetting("company.phone"), getSetting("company.address")]);
  const tel = coPhone ? `tel:${String(coPhone).replace(/\D/g, "")}` : null;
  if (!customerId) return <SignIn sp={sp} phone={coPhone ? fmtPhone(String(coPhone)) : null} tel={tel} />;

  const tab: Tab = sp.tab && sp.tab in TABS ? (sp.tab as Tab) : "home";
  const d = await loadPortal(customerId);
  if (!(await getSession())) await db.customer.update({ where: { id: customerId }, data: { portalSeenAt: new Date() } }).catch(() => {});

  return (
    <main className="min-h-screen bg-[#f4f3f0] pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-10">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="h-10 w-10 rounded-lg bg-black object-contain" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate font-semibold text-slate-900">My Ryze</p>
            <p className="truncate text-xs text-slate-500">{d.customer.displayName}</p>
          </div>
          {tel && <a href={tel} className="rounded-full bg-violet-50 px-3 py-2 text-sm font-semibold text-violet-800">Call us</a>}
          <form action={signOutAction}><button className="px-1 py-2 text-sm text-slate-500">Sign out</button></form>
        </div>
        <nav className="mx-auto hidden max-w-3xl gap-1 px-3 pb-2 sm:flex" aria-label="Portal">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <Link key={t} href={t === "home" ? "/portal" : `/portal?tab=${t}`} className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ${t === tab ? "bg-violet-700 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              <Icon d={ICONS[t]} className="h-4 w-4" />{TABS[t]}</Link>))}
        </nav>
      </header>

      <div className="mx-auto max-w-3xl space-y-5 px-4 py-5">
        {sp.ok && <p className="rounded-xl bg-green-50 p-4 text-green-800 ring-1 ring-green-200">{sp.ok === "sent" ? "Message sent. We'll get back to you soon." : sp.ok}</p>}
        {sp.error && <p className="rounded-xl bg-red-50 p-4 text-red-800 ring-1 ring-red-200">{sp.error}</p>}
        {tab === "home" && <Home d={d} />}
        {tab === "design" && <Design d={d} />}
        {tab === "docs" && <Documents d={d} />}
        {tab === "photos" && <Photos d={d} />}
        {tab === "warranty" && <Warranty d={d} phone={coPhone ? fmtPhone(String(coPhone)) : null} />}
        {tab === "messages" && <Messages d={d} />}
        <p className="pt-4 text-center text-xs text-slate-400">Ryze Outdoor Creations{coAddress ? ` · ${coAddress}` : ""}</p>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden" aria-label="Portal">
        <ul className="grid grid-cols-6">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <li key={t}><Link href={t === "home" ? "/portal" : `/portal?tab=${t}`} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${t === tab ? "text-violet-700" : "text-slate-500"}`}>
              <Icon d={ICONS[t]} /><span className="truncate">{TABS[t]}</span></Link></li>))}
        </ul>
      </nav>
    </main>
  );
}

// ── Signed out ─────────────────────────────────────────────────────────────────

function SignIn({ sp, phone, tel }: { sp: SP; phone: string | null; tel: string | null }) {
  return (
    <main className="min-h-screen bg-[#f4f3f0] px-4 py-8">
      <div className="mx-auto max-w-md space-y-5">
        <section className="overflow-hidden rounded-[2rem] bg-[linear-gradient(120deg,#0b0b14,#3b0f7a_45%,#c2187a_80%,#22d3ee)] p-7 text-center text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="mx-auto h-20 w-20 rounded-2xl bg-black object-contain ring-4 ring-white/80" />
          <h1 className="mt-5 text-2xl font-bold">Your Ryze customer portal</h1>
          <p className="mt-2 text-white/90">Your project status, schedule, documents, photos, payments and warranty, all in one place.</p>
        </section>
        <section className={card}>
          {sp.sent ? (
            <div className="space-y-3 text-center">
              <p className="text-4xl" aria-hidden>{sp.sent === "email" ? "📧" : "📱"}</p>
              <h2 className="text-xl font-bold text-slate-900">Check your {sp.sent === "email" ? "email" : "texts"}</h2>
              <p className="text-slate-600">If that {sp.sent === "email" ? "email address" : "number"} is on file with us, we just sent you a link that signs you in. It works for 24 hours.</p>
              <p className="text-sm text-slate-500">Nothing came? <Link href="/portal" className="font-medium text-violet-700 underline">Try again</Link>{phone && tel ? <> or call us at <a href={tel} className="font-medium text-violet-700 underline">{phone}</a></> : null}.</p>
            </div>
          ) : (
            <form action={requestLinkAction} className="space-y-4">
              {sp.out && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">You&apos;re signed out.</p>}
              {sp.expired && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">That link has expired or was replaced. Get a new one below.</p>}
              {sp.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{sp.error}</p>}
              <div>
                <h2 className="text-xl font-bold text-slate-900">Sign in</h2>
                <p className="mt-1 text-slate-600">Type the email or mobile number you gave us. We&apos;ll send you a link. No password needed.</p>
              </div>
              <label className="block text-sm font-medium text-slate-700">Email or mobile number
                <input name="contact" required autoComplete="email" inputMode="email" placeholder="you@example.com or 480-555-1234"
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-3 text-base" /></label>
              <PortalSubmit className={`${btn} w-full`}>Send my link</PortalSubmit>
            </form>
          )}
        </section>
        {phone && tel && <p className="text-center text-sm text-slate-500">Questions? Call <a href={tel} className="font-medium text-violet-700">{phone}</a></p>}
      </div>
    </main>
  );
}

// ── Home ───────────────────────────────────────────────────────────────────────

function Home({ d }: { d: PortalData }) {
  const toSign = d.contracts.filter((c) => c.status !== "signed");
  const toReview = d.quotes.filter((q) => q.status === "sent" || q.status === "viewed");
  const due = d.invoices.filter((i) => i.owed > 0.005);
  const lead = !d.active.length && !d.finished.length;
  const hello = d.active.length ? `Here's where your project stands. Everything else is a tap away below.` : (toReview.length ? "Your proposal is ready to look over." : d.upcoming.length && lead ? "We're looking forward to meeting you." : d.finished.length ? "Thanks for being a Ryze customer. Your warranty and photos are always here." : "Welcome! Everything about your project will show up here.");
  return (<>
    <section className="overflow-hidden rounded-[1.75rem] bg-[linear-gradient(120deg,#0b0b14,#3b0f7a_45%,#c2187a_85%)] p-6 text-white">
      <h1 className="text-2xl font-bold sm:text-3xl">Hi {d.first}! 👋</h1>
      <p className="mt-2 text-white/90">{hello}</p>
      {d.upcoming[0] && (
        <p className="mt-4 inline-block rounded-2xl bg-white/15 px-4 py-3 ring-1 ring-white/25">
          <span className="block text-[11px] font-semibold uppercase tracking-widest text-white/70">Next up · {d.upcoming[0].title}</span>
          <span className="block text-lg font-bold">{longDay(d.upcoming[0].at)}{d.upcoming[0].allDay ? "" : ` at ${time(d.upcoming[0].at)}`}</span>
        </p>)}
    </section>

    {(toSign.length > 0 || toReview.length > 0 || due.length > 0) && (
      <section className="space-y-2">
        <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-slate-500">Needs your attention</h2>
        {toSign.map((c) => <ActionRow key={c.id} href={`/c/${c.publicToken}`} title="Sign your agreement" sub={`${c.title} · ${usd(c.total, 2)}`} cta="Sign" />)}
        {toReview.map((q) => <ActionRow key={q.id} href={`/q/${q.publicToken}`} title="Review your proposal" sub={`${q.title ?? `Proposal #${q.number}`} · ${usd(q.total, 2)}`} cta="Open" />)}
        {due.map((i) => <ActionRow key={i.id} href={`/i/${i.token}`} title={`${usd(i.owed, 2)} ${/due now/i.test(i.dueNote) ? "due now" : "balance"}`} sub={`Invoice #${i.number}${i.financedBy ? ` · ${i.financedBy} pays the rest after your project` : ""}`} cta="View" />)}
      </section>)}

    {d.active.map((j) => <ProjectCard key={j.id} j={j} />)}

    <section className={card}>
      <h2 className="text-lg font-semibold text-slate-900">Coming up</h2>
      {d.upcoming.length ? (
        <ul className="mt-3 divide-y divide-slate-100">{d.upcoming.slice(0, 6).map((u, i) => (
          <li key={i} className="flex items-center gap-3 py-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-violet-50 text-center leading-none text-violet-800">
              <span><span className="block text-[10px] font-semibold uppercase">{u.at.toLocaleDateString("en-US", { timeZone: TZ, month: "short" })}</span>
                <span className="block text-lg font-bold">{u.at.toLocaleDateString("en-US", { timeZone: TZ, day: "numeric" })}</span></span></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">{u.title}</span>
              <span className="block truncate text-sm text-slate-500">{u.at.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long" })}{u.allDay ? "" : ` · ${time(u.at)}`}{u.detail ? ` · ${u.detail}` : ""}</span></span>
          </li>))}</ul>
      ) : <p className="mt-2 text-slate-500">Nothing on the calendar right now. We&apos;ll add your next visit here as soon as it&apos;s booked.</p>}
    </section>

    <section className="grid grid-cols-2 gap-3">
      <Tile href="/portal?tab=design" icon={ICONS.design} title="My Design" sub={designCount(d) ? "2D, 3D & measurements" : "Coming soon"} />
      <Tile href="/portal?tab=docs" icon={ICONS.docs} title="Documents" sub={`${d.contracts.length + d.quotes.length + d.invoices.length} on file`} />
      <Tile href="/portal?tab=photos" icon={ICONS.photos} title="Photos" sub={d.photos.length ? `${d.photos.length} from your project` : "Coming soon"} />
      <Tile href="/portal?tab=warranty" icon={ICONS.warranty} title="Warranty" sub={d.finished.length ? "Coverage & service" : "Starts when we finish"} />
      <Tile href="/portal?tab=messages" icon={ICONS.messages} title="Message us" sub="We usually reply the same day" />
    </section>
  </>);
}

function ActionRow({ href, title, sub, cta }: { href: string; title: string; sub: string; cta: string }) {
  return (
    <a href={href} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-violet-200">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-violet-600" />
      <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">{title}</span><span className="block truncate text-sm text-slate-500">{sub}</span></span>
      <span className="rounded-full bg-violet-700 px-4 py-2 text-sm font-semibold text-white">{cta}</span>
    </a>
  );
}

function Tile({ href, icon, title, sub }: { href: string; icon: string; title: string; sub: string }) {
  return (
    <Link href={href} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 active:bg-slate-50">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-50 text-violet-700"><Icon d={icon} /></span>
      <span className="mt-3 block font-semibold text-slate-900">{title}</span>
      <span className="block text-sm text-slate-500">{sub}</span>
    </Link>
  );
}

function ProjectCard({ j }: { j: PortalData["active"][number] }) {
  return (
    <section className={card}>
      <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Your project</p>
      <h2 className="mt-0.5 text-lg font-semibold text-slate-900">{j.title}</h2>
      <p className="mt-1 text-slate-600">{j.say}</p>
      <ol className="mt-5 space-y-0">
        {PORTAL_STEPS.map((s, i) => {
          const done = i < j.step, now = i === j.step;
          return (
            <li key={s} className="relative flex gap-3 pb-4 last:pb-0">
              {i < PORTAL_STEPS.length - 1 && <span className={`absolute left-[13px] top-7 h-[calc(100%-1.25rem)] w-0.5 ${done ? "bg-green-500" : "bg-slate-200"}`} />}
              <span className={`relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${done ? "bg-green-600 text-white" : now ? (j.onHold ? "bg-amber-500 text-white" : "bg-violet-700 text-white ring-4 ring-violet-100") : "bg-slate-100 text-slate-500"}`}>{done ? "✓" : i + 1}</span>
              <span className={`pt-0.5 ${now ? "font-semibold text-slate-900" : done ? "text-slate-700" : "text-slate-400"}`}>{s}{now && j.onHold ? " · on hold" : ""}
                {now && s === "Install" && j.next ? <span className="block text-sm font-normal text-violet-700">{longDay(j.next)}</span> : null}</span>
            </li>);
        })}
      </ol>
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-slate-100 pt-3 text-sm text-slate-600">
        {j.next && j.step < 4 && <span>Install day: <b className="text-slate-900">{longDay(j.next)}</b></span>}
        {j.pm && <span>Project manager: <b className="text-slate-900">{j.pm}</b></span>}
      </div>
    </section>
  );
}

// ── Documents ──────────────────────────────────────────────────────────────────

function DocRow({ href, title, sub, status, tone, amount }: { href: string; title: string; sub: string; status: string; tone: "green" | "violet" | "slate" | "amber"; amount?: string }) {
  const tones = { green: "bg-green-50 text-green-800", violet: "bg-violet-50 text-violet-800", slate: "bg-slate-100 text-slate-700", amber: "bg-amber-50 text-amber-900" };
  return (
    <li><a href={href} className="flex items-center gap-3 px-4 py-3.5 active:bg-slate-50">
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-slate-900">{title}</span>
        <span className="block truncate text-sm text-slate-500">{sub}</span></span>
      <span className="text-right">{amount && <span className="block font-semibold tabular-nums text-slate-900">{amount}</span>}
        <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{status}</span></span>
      <span className="text-slate-300" aria-hidden>›</span>
    </a></li>
  );
}
const Group = ({ title, children, empty }: { title: string; children: React.ReactNode[]; empty: string }) => (
  <section>
    <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
    {children.length ? <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">{children}</ul>
      : <p className="rounded-2xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-200/70">{empty}</p>}
  </section>
);

function Documents({ d }: { d: PortalData }) {
  return (<>
    <h1 className="text-2xl font-bold text-slate-900">Documents</h1>
    <Group title="Invoices & payments" empty="No invoices yet.">
      {d.invoices.map((i) => <DocRow key={i.id} href={`/i/${i.token}`} title={`Invoice #${i.number}`} sub={[i.title, `Paid ${usd(i.paid, 2)} of ${usd(i.total, 2)}`].filter(Boolean).join(" · ")}
        amount={i.owed > 0.005 ? usd(i.owed, 2) : undefined} status={i.owed > 0.005 ? i.dueNote.replace(/^\$[\d,.]+ /, "") : i.financedBy ? `${i.financedBy} pays the rest` : "Paid"}
        tone={i.owed > 0.005 ? "violet" : i.financedBy ? "slate" : "green"} />)}
    </Group>
    <Group title="Agreements" empty="No agreements yet.">
      {d.contracts.map((c) => <DocRow key={c.id} href={`/c/${c.publicToken}`} title={c.title} sub={`Agreement #${c.number}${c.signedAt ? ` · signed ${shortDate(c.signedAt)}` : ""}`}
        amount={usd(c.total, 2)} status={CONTRACT_STATUS[c.status] ?? c.status} tone={c.status === "signed" ? "green" : "violet"} />)}
    </Group>
    <Group title="Proposals" empty="No proposals yet.">
      {d.quotes.map((q) => <DocRow key={q.id} href={`/q/${q.publicToken}`} title={q.title ?? `Proposal #${q.number}`} sub={`Proposal #${q.number}${q.sentAt ? ` · ${shortDate(q.sentAt)}` : ""}`}
        amount={usd(q.total, 2)} status={QUOTE_STATUS[q.status] ?? q.status} tone={q.status === "approved" || q.status === "converted" ? "green" : q.status === "changes_requested" ? "amber" : "violet"} />)}
    </Group>
    <p className="px-1 text-sm text-slate-500">Each document opens in full. You can print it or save it as a PDF from there.</p>
  </>);
}

// ── My Design ──────────────────────────────────────────────────

function Design({ d }: { d: PortalData }) {
  const many = d.designs.length > 1;
  const count = designCount(d);
  return (<>
    <h1 className="text-2xl font-bold text-slate-900">My Design</h1>
    {count ? (<>
      <p className="-mt-3 text-sm text-slate-500">The design for your new outdoor space. Turn it around in 3D and check the measurements.</p>
      {d.designs.map((q) => (
        <div key={q.quoteId} className="space-y-5">
          {many && <h2 className="px-1 text-lg font-semibold text-slate-900">{q.title}</h2>}
          {q.drawings.map((g) => (
            <section key={g.id} className={card}>
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Site plan</p>
              <h3 className="mt-0.5 text-lg font-semibold text-slate-900">{g.name}</h3>
              <a href={g.imageUrl} target="_blank" rel="noopener" className="mt-3 block overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.imageUrl} alt={`${g.name} (2D plan with measurements)`} loading="lazy" className="max-h-[70vh] w-full object-contain" />
              </a>
              <p className="mt-1.5 text-xs text-slate-500">2D plan · tap to see it full size</p>
              <div className="mt-3"><PortalYard3D data={g.data} products={g.products} symbols={g.symbols} designs={g.designs} /></div>
              {g.measurements.length > 0 && (<div className="mt-4">
                <h4 className="font-semibold text-slate-900">Measurements</h4>
                <ul className="mt-2 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
                  {g.measurements.map((m) => <li key={m.name} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                    <span className="min-w-0 text-slate-700">{m.name}</span><span className="shrink-0 font-semibold text-slate-900">{m.value}</span></li>)}
                </ul>
                <p className="mt-1.5 text-xs text-slate-500">Measured from the design. Final numbers are confirmed on site.</p>
              </div>)}
            </section>))}
          {q.pergolas.map((p, n) => (
            <section key={`p${n}`} className={card}>
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Pergola{q.pergolas.length > 1 ? ` ${n + 1}` : ""}</p>
              <div className="mt-2"><PergolaShowcase design={p.design} palette={p.palette} imageUrl={p.imageUrl} brand="#6d28d9" /></div>
            </section>))}
          {q.bbq && (
            <section className={card}>
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Outdoor kitchen & fire pit</p>
              <div className="mt-2"><BbqShowcase design={q.bbq.design} palette={q.bbq.palette} accessories={q.bbq.accessories} imageUrl={q.bbq.imageUrl} brand="#6d28d9" /></div>
            </section>)}
          {q.pictures.map((g) => (
            <section key={g.id} className={card}>
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">{g.label}</p>
              <a href={g.url} target="_blank" rel="noopener" className="mt-3 block overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.url} alt={g.label} loading="lazy" className="max-h-[70vh] w-full object-contain" />
              </a>
            </section>))}
        </div>))}
      {d.photos.length > 0 && <Link href="/portal?tab=photos" className="block text-center font-semibold text-violet-700">See your yard photos ›</Link>}
    </>) : <p className={`${card} text-center text-slate-600`}>Your design will show up here once your sales rep builds it with you.</p>}
  </>);
}

const designCount = (d: PortalData) => d.designs.reduce((t, q) => t + q.drawings.length + q.pergolas.length + (q.bbq ? 1 : 0) + q.pictures.length, 0);

// ── Photos ─────────────────────────────────────────────────────────────────────

const PHASE_ORDER = ["after", "during", "before", "site_survey", "issue"];
const PHASE_HEADINGS: Record<string, string> = { after: "Finished", during: "In progress", before: "Before", site_survey: "Before", issue: "Notes" };

function Photos({ d }: { d: PortalData }) {
  const groups = new Map<string, PortalData["photos"]>();
  for (const r of [...d.photos].sort((a, b) => PHASE_ORDER.indexOf(a.phase) - PHASE_ORDER.indexOf(b.phase))) {
    const h = PHASE_HEADINGS[r.phase] ?? "Photos";
    groups.set(h, [...(groups.get(h) ?? []), r]);
  }
  return (<>
    <h1 className="text-2xl font-bold text-slate-900">Project photos</h1>
    {d.photos.length ? (<>
      <p className="-mt-3 text-sm text-slate-500">Tap a photo to see it full size.</p>
      <div className="-mt-4"><PublicGallery token="" base="/portal/photo" groups={[...groups].map(([title, list]) => ({ title, items: list.map((p) => ({ id: p.id, video: p.kind === "video", caption: p.caption ?? p.requirement?.name ?? null, v: p.markedUp ? 2 : 1 })) }))} /></div>
    </>) : <p className={`${card} text-center text-slate-600`}>Your project photos will show up here. Your sales rep&apos;s yard photos show up here, then our crew&apos;s before, during and after shots.</p>}
  </>);
}

// ── Warranty ───────────────────────────────────────────────────────────────────

function Warranty({ d, phone }: { d: PortalData; phone: string | null }) {
  const projects = [...d.finished, ...d.active.map((a) => ({ id: a.id, number: a.number, title: a.title, completedAt: null }))];
  return (<>
    <h1 className="text-2xl font-bold text-slate-900">Warranty & service</h1>
    {d.warranty.length ? d.warranty.map((w) => (
      <section key={w.jobId} className={card}>
        <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Completed {w.start ? shortDate(w.start) : ""}</p>
        <h2 className="mt-0.5 text-lg font-semibold text-slate-900">{w.title}</h2>
        {w.rows.length ? (
          <ul className="mt-3 divide-y divide-slate-100">{w.rows.map((r) => (
            <li key={r.key} className="flex items-start gap-3 py-2.5">
              <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${r.covered ? "bg-green-500" : "bg-slate-300"}`} />
              <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{r.label}</span>
                <span className="block text-sm text-slate-500">{r.items.slice(0, 3).join(", ")}{r.items.length > 3 ? "…" : ""}</span></span>
              <span className="text-right text-sm"><span className="block font-semibold text-slate-900">{r.length}</span>
                <span className={r.covered ? "text-green-700" : "text-slate-500"}>{!r.endsAt ? "Covered" : r.covered ? `Until ${shortDate(r.endsAt)}` : `Ended ${shortDate(r.endsAt)}`}</span></span>
            </li>))}</ul>
        ) : <p className="mt-2 text-sm text-slate-500">Ask us about the warranty on this project.</p>}
      </section>
    )) : <p className={`${card} text-slate-600`}>Your warranty starts the day we finish your project. Once it&apos;s done, you&apos;ll see what&apos;s covered and for how long right here.</p>}
    {(d.warrantyCfg.exclusions || d.warrantyCfg.fee > 0) && (
      <p className="px-1 text-sm text-slate-500">{d.warrantyCfg.exclusions} {d.warrantyCfg.fee > 0 ? `If a visit finds the problem isn't covered, there's a ${usd(d.warrantyCfg.fee)} assessment fee plus labor and materials. We'll always tell you before any work is done.` : ""}</p>)}

    <section id="request" className={`${card} scroll-mt-24`}>
      <h2 className="text-lg font-semibold text-slate-900">Request a service visit</h2>
      <p className="mt-1 text-sm text-slate-600">Something not right? Tell us what you&apos;re seeing, add a few photos, and our project team will reach out to schedule a visit.</p>
      <PortalRequestForm projects={projects.map((p) => ({ id: p.id, label: `${p.title}${p.completedAt ? ` (finished ${shortDate(p.completedAt)})` : ""}` }))} phone={phone} />
    </section>

    {d.serviceCalls.length > 0 && (
      <section>
        <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-slate-500">Your service requests</h2>
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">{d.serviceCalls.map((s) => (
          <li key={s.id} className="px-4 py-3">
            <div className="flex items-start gap-3">
            <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">Request #{s.number}</span>
              <span className="block text-sm text-slate-500 line-clamp-2">{s.issue}</span></span>
            <span className="text-right text-sm"><span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${s.state.dot === "green" ? "bg-green-50 text-green-800" : s.state.dot === "blue" ? "bg-violet-50 text-violet-800" : s.state.dot === "amber" ? "bg-amber-50 text-amber-900" : "bg-slate-100 text-slate-600"}`}>
              {s.state.label === "To schedule" ? "Received" : s.state.label}</span>
              {"at" in s.state && s.state.at && <span className="mt-0.5 block text-slate-500">{shortDate(s.state.at)}</span>}</span>
            </div>
            {s.photos.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">{s.photos.map((p, i) => (
                <li key={p.id}><a href={`/portal/photo/${p.id}?v=${p.markedUp ? 2 : 1}`} target="_blank" rel="noopener" className="block h-16 w-16 overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/portal/photo/${p.id}?v=${p.markedUp ? 2 : 1}&thumb=1`} alt={`Your photo ${i + 1} for request #${s.number}`} loading="lazy" className="h-full w-full object-cover" /></a></li>))}</ul>)}
            {s.open && s.photos.length < MAX_REQUEST_PHOTOS && <PortalAddPhotos callId={s.id} number={s.number} room={MAX_REQUEST_PHOTOS - s.photos.length} />}
          </li>))}</ul>
      </section>)}
  </>);
}

// ── Messages ───────────────────────────────────────────────────────────────────

function Messages({ d }: { d: PortalData }) {
  let last = 0;
  return (<>
    <h1 className="text-2xl font-bold text-slate-900">Messages</h1>
    <section className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/70">
      {d.texts.length ? (
        <div className="space-y-1">{d.texts.map((m) => {
          const mine = m.direction === "in";
          const gap = m.sentAt.getTime() - last > 30 * 60_000;
          last = m.sentAt.getTime();
          return (
            <div key={m.id}>
              {gap && <p className="my-2 text-center text-[11px] text-slate-400">{shortDate(m.sentAt)} · {time(m.sentAt)}</p>}
              <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <p className={`max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-[15px] leading-snug ${mine ? "rounded-br-md bg-violet-700 text-white" : "rounded-bl-md bg-slate-100 text-slate-900"}`}>
                  {m.body || (m.mediaUrls.length ? "📷 Picture" : "")}</p>
              </div>
            </div>);
        })}</div>
      ) : <p className="p-3 text-center text-slate-500">No messages yet. Ask us anything about your project.</p>}
    </section>
    <form id="compose" action={sendPortalMessageAction} className={`${card} scroll-mt-24 space-y-3`}>
      <label className="block text-sm font-medium text-slate-700">Message the Ryze team
        <textarea name="body" required rows={3} maxLength={2000} placeholder="Type your message" className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-3 text-base" /></label>
      <div className="flex flex-wrap items-center gap-3">
        <PortalSubmit className={btn}>Send</PortalSubmit>
        <p className="flex-1 text-sm text-slate-500">{d.customer.phone ? `We'll reply by text to ${fmtPhone(d.customer.phone)}, and it shows up here too.` : "We'll get back to you by phone or email."}</p>
      </div>
    </form>
  </>);
}

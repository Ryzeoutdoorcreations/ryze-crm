"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Every Settings screen, grouped for the tile grid on /settings. `access` is the path whose permission decides whether it shows. */
export const SETTINGS_GROUPS: { title: string; items: { href: string; label: string; icon: string; blurb: string; access?: string }[] }[] = [
  { title: "Team", items: [
    { href: "/settings/users", label: "Users", icon: "👤", blurb: "Add people, reset passwords" },
    { href: "/settings/roles", label: "Roles & permissions", icon: "🔐", blurb: "What each role can see and do" },
    { href: "/settings/onboarding", label: "Onboarding paperwork", icon: "📝", blurb: "Forms new hires e-sign before they get in" },
    { href: "/settings/training", label: "Training", icon: "🎓", blurb: "Who finished their role's walkthrough; assign it again" },
    { href: "/settings/crews", label: "Crews", icon: "👷", blurb: "Install crews and subs" },
    { href: "/settings/crews/rates", label: "Install rate sheets", icon: "💲", blurb: "What subs are paid per service", access: "/settings/crews" },
  ] },
  { title: "Sales", items: [
    { href: "/settings/price-book", label: "Price book", icon: "📖", blurb: "Products, photos, costs" },
    { href: "/settings/price-book?view=design", label: "Design tool products", icon: "✏️", blurb: "Drawing sections, looks and quantity rules for each product", access: "/settings/price-book" },
    { href: "/settings/selections", label: "Colors & materials", icon: "🎨", blurb: "Choices customers pick from" },
    { href: "/settings/drawing-shapes", label: "Drawing shapes", icon: "📐", blurb: "Custom shapes, fill colours & textures, line looks" },
    { href: "/settings/pergola", label: "Pergola designer", icon: "🏗️", blurb: "3D designer colors, fans and lights" },
    { href: "/settings/bbq", label: "BBQ island designer", icon: "🍖", blurb: "Countertops, stucco and stone colors, island and fire pit prices" },
    { href: "/settings/presentation", label: "Presentation", icon: "🖼️", blurb: "The sales deck slides" },
    { href: "/settings/contracts", label: "Contract terms", icon: "📜", blurb: "Terms, deposits, company info" },
    { href: "/settings/booking", label: "Online booking", icon: "📅", blurb: "Customers book themselves: website and Google" },
    { href: "/settings/celebrations", label: "Sale celebrations", icon: "🎉", blurb: "Team shout-out in Messages when a contract is signed" },
  ] },
  { title: "Production", items: [
    { href: "/settings/vendors", label: "Vendors & materials", icon: "🚚", blurb: "Who we order from, purchase orders" },
    { href: "/settings/checklist", label: "Project checklist", icon: "✅", blurb: "Job steps and customer updates" },
    { href: "/settings/photos", label: "Required photos", icon: "📷", blurb: "Photos to take at each stage" },
    { href: "/settings/gallery", label: "Gallery", icon: "🖼️", blurb: "Product styles for past work" },
    { href: "/settings/warranty", label: "Warranty", icon: "🛡️", blurb: "Coverage lengths and fees" },
  ] },
  { title: "Events", items: [
    { href: "/settings/events", label: "Events", icon: "🎪", blurb: "Ambassador bonuses and pay" },
  ] },
  { title: "System", items: [
    { href: "/settings/notifications", label: "Notifications", icon: "🔔", blurb: "Which notifications each role gets" },
    { href: "/settings/automations", label: "Automations", icon: "⚡", blurb: "Rules that run on their own" },
    { href: "/settings/customer-messages", label: "Customer messages", icon: "📨", blurb: "Automatic texts and emails to customers" },
    { href: "/settings/reviews", label: "Google reviews", icon: "⭐", blurb: "NiceJob review requests after a job" },
    { href: "/settings/integrations", label: "Integrations", icon: "🔌", blurb: "Email, payments, financing (Owner only)" },
    { href: "/settings/ai", label: "AI assistant", icon: "✨", blurb: "Onyx, voice and monthly budget" },
    { href: "/settings/ai-agents", label: "AI agents", icon: "🛰️", blurb: "ChatGPT, Claude, Grok read-only access (Owner only)" },
    { href: "/settings/jobber", label: "Jobber migration", icon: "📥", blurb: "Copy everything from Jobber (Owner only)" },
    { href: "/settings/backup", label: "Backup", icon: "💾", blurb: "Download a copy of everything" },
    { href: "/settings/data-export", label: "Data export", icon: "📊", blurb: "Six tables for the CFO + nightly Google Sheet" },
  ] },
];

export const SETTINGS_TABS = SETTINGS_GROUPS.flatMap((g) => g.items);

/** The tile grid on /settings: the same big buttons as the home screen, one per section the person can open. */
export function SettingsGrid({ allowed }: { allowed: string[] }) {
  const groups = SETTINGS_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => allowed.includes(i.access ?? i.href)) })).filter((g) => g.items.length);
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.title}>
          {groups.length > 1 && <h2 className="mb-2 font-semibold text-slate-900">{g.title}</h2>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {g.items.map((t) => (
              <Link key={t.href} href={t.href} className="flex min-h-28 flex-col justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 transition active:scale-[0.98] hover:border-violet-300 hover:shadow-sm">
                <span aria-hidden className="text-2xl">{t.icon}</span>
                <span>
                  <span className="block font-medium text-slate-900">{t.label}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-slate-500">{t.blurb}</span>
                </span>
              </Link>))}
          </div>
        </section>))}
    </div>
  );
}

/** "← Settings" above a section's own page. Deeper pages (rate sheets, PO items) already link back to their parent. */
export function SettingsBack() {
  const path = usePathname();
  if (path.split("/").filter(Boolean).length !== 2) return null;
  return (
    <Link href="/settings" className="-ml-1 inline-flex items-center gap-1 rounded-lg px-1 py-1 text-sm font-medium text-violet-700 hover:underline">
      <span aria-hidden className="text-lg leading-none">‹</span> Settings
    </Link>
  );
}

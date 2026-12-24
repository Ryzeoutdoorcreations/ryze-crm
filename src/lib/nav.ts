import { can, canSeeCosts, type Module } from "./permissions";
import { settingsTabsFor } from "./settings-access";
import { reportTabsFor } from "./report-tabs";
import { canSeeGallery } from "./gallery-access";
import { canSeeSlots } from "./slot-access";
import { canSeeChangeOrders } from "./change-order-access";
import type { getSession } from "./auth";

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

export const NAV: { href: string; label: string; module: Module | null; icon: string }[] = [
  { href: "/", label: "Home", module: null, icon: "🏠" },
  { href: "/messages", label: "Messages", module: null, icon: "💬" },
  { href: "/meetings", label: "Video meetings", module: null, icon: "📹" },
  { href: "/texts", label: "Customer texts", module: null, icon: "📱" },
  { href: "/assistant", label: "Onyx", module: "ai", icon: "✨" },
  { href: "/dashboard", label: "Dashboard", module: "dashboard", icon: "📊" },
  { href: "/brief", label: "Daily brief", module: null, icon: "🌅" },
  { href: "/command-center", label: "AI Command Center", module: null, icon: "🧭" },
  { href: "/follow-ups", label: "Follow-ups", module: null, icon: "🔁" },
  { href: "/new-leads", label: "Lead pipeline", module: "leads", icon: "📥" },
  { href: "/leads", label: "Book New Lead", module: "leads", icon: "➕" },
  { href: "/design", label: "Ryze Design Tool", module: "quotes", icon: "📐" },
  { href: "/schedule", label: "Calendar", module: "scheduling", icon: "📅" },
  { href: "/calendar", label: "Assign Sales Appointment", module: "scheduling", icon: "🗂️" },
  { href: "/pipeline", label: "Sales pipeline", module: "pipeline", icon: "💼" },
  { href: "/leaderboard", label: "Leaderboard", module: "sales_performance", icon: "🏆" },
  { href: "/reports", label: "Reports", module: "reports", icon: "📈" },
  { href: "/projects", label: "Projects", module: "projects", icon: "📋" },
  { href: "/production", label: "Production Pipeline", module: "production", icon: "🏗️" },
  { href: "/jobs", label: "Jobs", module: "production", icon: "🧰" },
  { href: "/pergolas", label: "Pergola installs", module: "pergola", icon: "⛱️" },
  { href: "/service", label: "Service calls", module: "warranty", icon: "🛡️" },
  { href: "/events", label: "Events", module: "events", icon: "🎪" },
  { href: "/slots", label: "Open slots", module: null, icon: "🎯" },
  { href: "/purchase-orders", label: "Purchase orders", module: "purchasing", icon: "📦" },
  { href: "/bills", label: "Vendor bills", module: "production", icon: "📨" },
  { href: "/gallery", label: "Gallery", module: null, icon: "🖼️" },
  { href: "/social", label: "Social", module: "marketing", icon: "📸" },
  { href: "/mailers", label: "Mailers", module: "marketing", icon: "📬" },
  { href: "/customers", label: "Customers", module: "customers", icon: "👥" },
  { href: "/quotes", label: "Quotes", module: "quotes", icon: "📝" },
  { href: "/contracts", label: "Contracts", module: "contracts", icon: "✍️" },
  { href: "/change-orders", label: "Change orders", module: null, icon: "🧩" },
  { href: "/invoices", label: "Invoices", module: "financials", icon: "💵" },
  { href: "/payouts", label: "Commissions & sub pay", module: "commissions", icon: "🧾" },
  { href: "/my-commissions", label: "My commissions", module: "sales_performance", icon: "💰" },
  { href: "/crew", label: "My jobs", module: "projects", icon: "🛠️" },
  { href: "/academy", label: "Ryze Academy", module: null, icon: "🎓" },
  { href: "/bugs", label: "Bug reports", module: null, icon: "🐞" },
  { href: "/settings", label: "Settings", module: "settings", icon: "⚙️" },
];
/** Bottom tabs on a phone, in order of preference; the first four the person can open are shown. */
const TAB_ORDER = ["/", "/schedule", "/customers", "/quotes", "/pipeline", "/crew", "/new-leads", "/leads", "/production", "/events", "/slots", "/pergolas"];

/** Reps (leaderboard access) see their own commissions; managers who run payouts use Commissions & sub pay instead. */
export const canSeeMyCommissions = (p: Session["perms"]) => can(p, "sales_performance") && !can(p, "commissions");

/** Same rule as textsAllowed in customer-texts.ts: anyone who works with customers or leads. */
export const textsVisible = (p: Session["perms"]) => can(p, "customers") || can(p, "leads") || can(p, "communications");

/** Follow-ups (/follow-ups): anyone who works leads or deals and can see texts. */
export const canSeeFollowUps = (p: Session["perms"]) => textsVisible(p) && (can(p, "leads") || can(p, "pipeline"));
/** Daily brief (/brief): owners and managers who see both the Lead pipeline and the Sales pipeline (not Sales Reps). */
export const canSeeBrief = (p: Session["perms"], ownRecordsOnly: boolean) => !ownRecordsOnly && can(p, "leads") && can(p, "pipeline");

/** The screens a person can open (menu and home page tiles), and the phone's bottom tabs. */
export function navFor(session: Session, opts: { messages: boolean } = { messages: true }) {
  const items = NAV.filter((n) => (n.href === "/messages" ? opts.messages
    : n.href === "/texts" ? textsVisible(session.perms) : n.href === "/settings" ? settingsTabsFor(session.perms).length > 0
    : n.href === "/projects" ? can(session.perms, "projects") && can(session.perms, "production")
    : n.href === "/gallery" ? canSeeGallery(session.perms)
    : n.href === "/bills" ? canSeeCosts(session.perms) && can(session.perms, "production") // same rule as canSeeBills

    : n.href === "/slots" ? canSeeSlots(session.perms, session.user.role.ownRecordsOnly)
    // Assign Sales Appointment is for the office; Sales Reps only see their own appointments (David 2026-12-05).
    : n.href === "/calendar" ? can(session.perms, "scheduling") && !session.user.role.ownRecordsOnly
    : n.href === "/change-orders" ? canSeeChangeOrders(session.perms)
    // Bug reports list: Owner and Admins (MANAGER_ROLES in bug-reports.ts). Everyone reports from the More menu.
    : n.href === "/bugs" ? ["owner", "general_manager"].includes(session.user.role.key)
    : n.href === "/my-commissions" ? canSeeMyCommissions(session.perms)
    // Book New Lead needs Leads "Add", not "See": brand ambassadors can book leads without seeing everyone else's.
    : n.href === "/leads" ? can(session.perms, "leads", "create")
    : n.href === "/follow-ups" ? canSeeFollowUps(session.perms)
    // AI Command Center (David 2026-12-18): Owner only for now (COMMAND_CENTER_ROLES in command-center/access.ts).
    : n.href === "/command-center" ? session.user.role.key === "owner"
    : n.href === "/brief" ? canSeeBrief(session.perms, session.user.role.ownRecordsOnly)
    : n.href === "/reports" ? reportTabsFor(session.perms).length > 0
    : n.href === "/crew" ? can(session.perms, "projects") && (!!session.user.crewMember || session.user.role.key === "installer")
    : !n.module || can(session.perms, n.module))).map(({ href, label, icon }) => ({ href, label, icon }));
  // Production-side roles (no sales pipeline) get Projects as their second tab.
  const order = can(session.perms, "pipeline") ? [...TAB_ORDER, "/projects"] : ["/", "/projects", ...TAB_ORDER.slice(1)];
  // David 2026-12-04: AXIS gets the middle bottom tab (3rd). Phones show 4 tabs, so there it's Home, Calendar, AXIS,
  // Customers (Quotes moves to More); wider screens keep Quotes and the pipelines after them. barLayout (bottom-bar.ts) centers it.
  const hasAxis = items.some((i) => i.href === "/assistant");
  const picked = order.filter((h) => items.some((i) => i.href === h));
  const tabs = hasAxis ? [...picked.slice(0, 2), "/assistant", ...picked.slice(2)].slice(0, 8) : picked.slice(0, 6);
  return { items, tabs };
}


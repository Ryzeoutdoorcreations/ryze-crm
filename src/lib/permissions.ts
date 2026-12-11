// Module keys match the numbered modules in Ryze's requirements document.
export const MODULES = [
  "dashboard", "leads", "pipeline", "sales_performance", "quotes", "contracts", "customers",
  "production", "scheduling", "projects", "purchasing", "crews", "job_costing", "financials",
  "financing", "commissions", "marketing", "communications", "warranty", "settings",
  "customer_portal", "automations", "reports", "ai", "audit_log", "events",
  // Events team areas (David, 2026-12-02): so brand ambassadors don't see everything.
  "events_all", "events_directory",
  // Reports (2026-11-30): each group can be given to a role on its own.
  "reports_money", "reports_production", "reports_profit", "my_reports",
  // Pergola install pipeline (David, 2026-12-02)
  "pergola",
] as const;
export type Module = (typeof MODULES)[number];

export const ACTIONS = ["view", "create", "edit", "approve", "delete", "export"] as const;
export type Action = (typeof ACTIONS)[number];

export type PermissionMap = Partial<Record<Module, Action[]>>;

const ALL: Action[] = [...ACTIONS];
const RW: Action[] = ["view", "create", "edit"];
const R: Action[] = ["view"];

/** Roles as David set them on 2026-11-27. Editable in Settings > Roles & permissions. */
const NO_DELETE: Action[] = ["view", "create", "edit", "approve", "export"];
export const DEFAULT_ROLES: { key: string; name: string; description: string; permissions: PermissionMap; ownRecordsOnly?: boolean }[] = [
  { key: "owner", name: "Owner", description: "Full company access",
    permissions: Object.fromEntries(MODULES.map((m) => [m, ALL])) as PermissionMap },
  { key: "general_manager", name: "Admin", description: "Full access, but cannot delete anything",
    permissions: Object.fromEntries(MODULES.map((m) => [m, NO_DELETE])) as PermissionMap },
  { key: "sales_manager", name: "Sales Manager", description: "Sales team, pipeline and performance",
    permissions: { dashboard: R, leads: ALL, pipeline: ALL, sales_performance: ["view", "export"], quotes: ["view", "create", "edit", "approve"], contracts: RW, customers: RW, financials: RW, commissions: R, marketing: R, communications: RW, reports: ["view", "export"], ai: R, scheduling: RW } },
  { key: "sales_rep", name: "Sales Rep", description: "Their own appointments, customers and deals; quotes and invoices; prices but not costs",
    ownRecordsOnly: true,
    permissions: { scheduling: RW, pipeline: ["view", "edit"], customers: ["view", "edit"], quotes: RW, contracts: RW, financials: ["view", "create"], sales_performance: ["view"], my_reports: R, ai: R } },
  { key: "setter", name: "Appointment Setter", description: "Leads and the calendar, for setting appointments",
    permissions: { leads: RW, scheduling: RW, my_reports: R, ai: R } },
  { key: "office", name: "Office Staff", description: "Everything except Settings; can manage automations",
    permissions: Object.fromEntries(MODULES.filter((m) => m !== "settings" && m !== "reports_profit").map((m) => [m, ALL])) as PermissionMap },
  { key: "production_manager", name: "Production Manager", description: "Production pipeline, all jobs, quotes and costs",
    permissions: { pergola: ALL, customers: R, production: ALL, commissions: ALL, projects: ALL, scheduling: ALL, quotes: R, job_costing: R, crews: RW, purchasing: RW, warranty: RW, reports_production: ["view", "export"], reports_profit: ["view", "export"], ai: R } },
  // Events team (2026-11-30): the manager runs events, the team and their pay; the team clock in and sign people up at the booth.
  { key: "events_manager", name: "Events Manager", description: "Events, the events team, their hours and pay, and leads from events",
    permissions: { events: ALL, events_all: R, events_directory: RW, leads: RW, scheduling: ["view", "create"], customers: R, ai: R } },
  { key: "event_staff", name: "Brand Ambassador", description: "Events team: the events they're working, clock in, sign customers up at the booth, see their own hours, mileage and bonuses",
    permissions: { events: R, leads: ["create"], scheduling: ["create"], ai: R } },
  // Marketing (2026-12-01): leads and where they come from, ad spend, customer-facing messages and booking. No costs, pay or deleting.
  { key: "marketing_manager", name: "Marketing Manager", description: "Leads and lead sources, lead source reports and ad spend, Instagram posts, customer messages, online booking, events and the team chat. No costs, pay or deleting",
    permissions: { leads: ["view", "create", "edit", "export"], customers: R, scheduling: R, reports: ["view", "edit", "export"], marketing: ["view", "create", "edit", "export"], events: R, events_all: R, events_directory: R, ai: R } },
  { key: "installer", name: "Field Crew", description: "Their jobs: customer name, address and work order. No pricing.",
    permissions: { projects: R, ai: R } },
  // Pergola installer (David, 2026-12-02): only the pergola install board, with what the job needs. No prices.
  { key: "pergola_installer", name: "Pergola Installer", description: "Only the pergola install pipeline: the client's name, phone and address, photos and the pergola work order. Books site visits and install dates and moves installs along. No pricing.",
    permissions: { pergola: RW } },
];

/**
 * The events team (Brand Ambassador, Events Manager) books appointments at the booth but never confirms them (Arash + Ron,
 * 2026-12-11): the office confirms with the customer. Holds even if Calendar "Edit" gets ticked for them on the roles screen.
 */
export const EVENTS_TEAM_ROLES = ["event_staff", "events_manager"];
export const canConfirmAppointments = (p: PermissionMap, roleKey: string | null | undefined) =>
  can(p, "scheduling", "edit") && !EVENTS_TEAM_ROLES.includes(roleKey ?? "");
/** Status buttons that confirm: Confirm and Unconfirmed issued. */
export const CONFIRM_STATUSES = ["confirmed", "unconfirmed"];

/** Every event, not just the ones this person is scheduled to work. */
export const seesAllEvents = (p: PermissionMap) => can(p, "events_all") || can(p, "events", "edit");

export function can(perms: PermissionMap, module: Module, action: Action = "view"): boolean {
  return perms[module]?.includes(action) ?? false;
}

export function mergePermissions(role: PermissionMap, overrides?: PermissionMap | null): PermissionMap {
  return { ...role, ...(overrides ?? {}) };
}

/** "Only their own records" roles (Sales Rep). David 2026-12-05: no Lead pipeline (Leads "See"/"Edit"), whatever the role
 *  screen says, so the rule holds even if a box gets ticked later. They can Book New Lead ("Add"); the lead and its
 *  appointment are theirs (src/app/(app)/leads/actions.ts). */
export function ownRecordsLimits(perms: PermissionMap, ownRecordsOnly: boolean): PermissionMap {
  if (!ownRecordsOnly) return perms;
  return { ...perms, leads: ["create"] };
}

/** Delete a quote: quote delete permission, or quote edit permission while it is still an unsent draft. */
export const canDeleteQuote = (p: PermissionMap, q: { status: string; sentAt: Date | null }) =>
  can(p, "quotes", "delete") || (can(p, "quotes", "edit") && q.status === "draft" && !q.sentAt);

/** Void an invoice (paid or not) or undo a void: invoice Approve or Delete permission (Owner, Admin, Office Staff by default). */
export const canVoidInvoice = (p: PermissionMap) => can(p, "financials", "approve") || can(p, "financials", "delete");
/** Remove an invoice, or one payment, for good: Owner and Admin only (David, 2026-12-02). Everyone else voids. */
export const canDeleteInvoice = (roleKey: string | null | undefined) => roleKey === "owner" || roleKey === "general_manager";
/** Delete a job for good (David, 2026-12-02): Owner and Admin any job; Sales Reps only their own customers' jobs,
 *  and only before any money moved (no payments, no finalized commission or sub pay). See src/lib/job-delete.ts. */
export const canDeleteJob = (roleKey: string | null | undefined) => roleKey === "owner" || roleKey === "general_manager" || roleKey === "sales_rep";
export const canDeleteAnyJob = (roleKey: string | null | undefined) => roleKey === "owner" || roleKey === "general_manager";

/** Internal cost and margin are hidden unless the user can approve quotes (module 05). */
export const canSeeCosts = (p: PermissionMap) => can(p, "quotes", "approve") || can(p, "job_costing");

/** What each area is called on screen, and whether it exists in the CRM yet. */
export const MODULE_INFO: Record<Module, { label: string; built: boolean; note?: string }> = {
  dashboard: { label: "Dashboard", built: true, note: "Company numbers on the home screen" },
  leads: { label: "Leads", built: true, note: "See = the Lead pipeline (every lead), log calls and texts. Add = Book New Lead and event sign-up, even without See" },
  scheduling: { label: "Calendar & appointments", built: true, note: "Book appointments, assign reps, confirm. Add alone (without See) books from Book New Lead and event sign-up" },
  pipeline: { label: "Sales pipeline", built: true, note: "See and move deals between stages" },
  quotes: { label: "Quotes", built: true, note: "Approve = discounts over the limit, and seeing costs and margins" },
  contracts: { label: "Contracts", built: true, note: "Create, send, record deposits; Delete = void" },
  customers: { label: "Customers", built: true },
  production: { label: "Production pipeline", built: true },
  financials: { label: "Invoices & payments", built: true, note: "Add = record deposits" },
  job_costing: { label: "Job costing", built: true, note: "View = see costs and margins on quotes" },
  settings: { label: "Settings", built: true, note: "Users, roles, automations, contract terms, imports" },
  sales_performance: { label: "Sales performance", built: true, note: "View = the sales leaderboard (close rate and revenue)" },
  projects: { label: "Project management", built: true, note: "Projects home, job checklist, photos and crew check-ins. Field Crew need See for My jobs" },
  purchasing: { label: "Purchasing", built: true, note: "Purchase orders to vendors; Edit = build, change and send POs" },
  crews: { label: "Crews", built: false },
  financing: { label: "Financing (GoodLeap)", built: false },
  commissions: { label: "Commissions & sub pay", built: true, note: "Edit = finalize rep commissions and sub payouts" },
  marketing: { label: "Marketing", built: true, note: "See = the Social calendar (Instagram posts). Edit = schedule Instagram posts and connect Instagram, and change customer messages, online booking, and the gallery and reviews settings" },
  communications: { label: "Calls & texts", built: false },
  warranty: { label: "Warranty & service", built: true, note: "Service calls and warranty checks. Add = open a call; Edit = book visits, close calls and change Settings › Warranty" },
  customer_portal: { label: "Customer portal", built: false },
  automations: { label: "Automations", built: false, note: "Managed in Settings for now" },
  reports: { label: "Reports: sales, setters & lead sources", built: true, note: "See = the whole team's sales, setter and lead source reports; Edit = type the monthly ad spend" },
  reports_money: { label: "Reports: money", built: true, note: "Sold vs. invoiced vs. collected, and who owes us money" },
  reports_production: { label: "Reports: production", built: true, note: "Jobs in each stage, jobs finished, days from signing to install" },
  reports_profit: { label: "Reports: profit per job", built: true, note: "Contract price minus materials, crew pay, commission and GoodLeap fee" },
  my_reports: { label: "Reports: my own numbers", built: true, note: "A rep's own sits, sales and close rate; a setter's own appointments set, sat and sold" },
  ai: { label: "AI assistant", built: true, note: "Ask questions about the CRM; it only sees what this role can see" },
  audit_log: { label: "Audit log", built: false },
  events: { label: "Events team", built: true, note: "See = the Events tab, clocking in, your own hours and the events you're working. Add/Edit = run events, the team, everyone's hours and event results. Approve = everyone's pay, rates, mileage and bonuses" },
  events_all: { label: "Events: every event", built: true, note: "See = every event on the Events list and calendar. Without it, people see only the events they're scheduled to work. Anyone who can Edit events sees them all" },
  pergola: { label: "Pergola installs", built: true, note: "See = the Pergola installs board (client name, phone, address, photos and the pergola work order, never prices). Edit = book site visits and install dates and move installs along. Approve = see every install, pick the installer and see the pergola purchase order. Without Approve, people see only installs assigned to them or not assigned yet" },
  events_directory: { label: "Events: directory & contacts", built: true, note: "See = the Directory tab and the organizer and venue phone numbers and emails on each event. Edit = add and change those contacts (with Events team Edit)" },
};

export const ACTION_LABELS: Record<Action, string> = { view: "See", create: "Add", edit: "Edit", approve: "Approve", delete: "Delete", export: "Export" };

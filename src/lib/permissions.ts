// Module keys match the numbered modules in Ryze's requirements document.
export const MODULES = [
  "dashboard", "leads", "pipeline", "sales_performance", "quotes", "contracts", "customers",
  "production", "scheduling", "projects", "purchasing", "crews", "job_costing", "financials",
  "financing", "commissions", "marketing", "communications", "warranty", "settings",
  "customer_portal", "automations", "reports", "ai", "audit_log",
] as const;
export type Module = (typeof MODULES)[number];

export const ACTIONS = ["view", "create", "edit", "approve", "delete", "export"] as const;
export type Action = (typeof ACTIONS)[number];

export type PermissionMap = Partial<Record<Module, Action[]>>;

const ALL: Action[] = [...ACTIONS];
const RW: Action[] = ["view", "create", "edit"];
const R: Action[] = ["view"];

/** Starting roles from the requirements (module 20). Editable later in Settings. */
export const DEFAULT_ROLES: { key: string; name: string; description: string; permissions: PermissionMap }[] = [
  { key: "owner", name: "Owner", description: "Full company access",
    permissions: Object.fromEntries(MODULES.map((m) => [m, ALL])) as PermissionMap },
  { key: "general_manager", name: "General Manager", description: "Company operations and reporting",
    permissions: Object.fromEntries(MODULES.filter((m) => m !== "settings").map((m) => [m, ["view", "create", "edit", "approve", "export"]])) as PermissionMap },
  { key: "sales_manager", name: "Sales Manager", description: "Sales team, pipeline and performance",
    permissions: { dashboard: R, leads: ALL, pipeline: ALL, sales_performance: ["view", "export"], quotes: ["view", "create", "edit", "approve"], contracts: RW, customers: RW, commissions: R, marketing: R, communications: RW, reports: ["view", "export"], ai: R, scheduling: R } },
  { key: "sales_rep", name: "Sales Rep", description: "Assigned customers, quotes and commissions",
    permissions: { leads: RW, pipeline: RW, quotes: RW, contracts: RW, customers: RW, commissions: R, communications: RW, scheduling: RW, ai: R } },
  { key: "setter", name: "Appointment Setter", description: "Leads and appointment scheduling",
    permissions: { leads: RW, pipeline: ["view", "edit"], customers: RW, communications: RW, scheduling: RW } },
  { key: "office", name: "Office Staff", description: "Customers, scheduling, invoicing and service",
    permissions: { customers: RW, leads: RW, pipeline: R, quotes: R, contracts: R, production: RW, scheduling: RW, projects: RW, financials: RW, financing: RW, warranty: RW, communications: RW, reports: ["view", "export"] } },
  { key: "production_manager", name: "Production Manager", description: "Production pipeline and scheduling",
    permissions: { customers: R, production: ALL, scheduling: ALL, projects: ALL, purchasing: RW, crews: RW, job_costing: R, warranty: RW, reports: R } },
  { key: "installer", name: "Field Crew", description: "Assigned jobs, scope and checklists",
    permissions: { projects: ["view", "edit"], scheduling: R } },
];

export function can(perms: PermissionMap, module: Module, action: Action = "view"): boolean {
  return perms[module]?.includes(action) ?? false;
}

export function mergePermissions(role: PermissionMap, overrides?: PermissionMap | null): PermissionMap {
  return { ...role, ...(overrides ?? {}) };
}

/** Internal cost and margin are hidden unless the user can approve quotes (module 05). */
export const canSeeCosts = (p: PermissionMap) => can(p, "quotes", "approve") || can(p, "job_costing");

/** What each area is called on screen, and whether it exists in the CRM yet. */
export const MODULE_INFO: Record<Module, { label: string; built: boolean; note?: string }> = {
  dashboard: { label: "Dashboard", built: true, note: "Company numbers on the home screen" },
  leads: { label: "Leads", built: true, note: "Add leads, log calls and texts, event sign-up" },
  scheduling: { label: "Calendar & appointments", built: true, note: "Book appointments, assign reps, confirm" },
  pipeline: { label: "Sales pipeline", built: true, note: "See and move deals between stages" },
  quotes: { label: "Quotes", built: true, note: "Approve = discounts over the limit, and seeing costs and margins" },
  contracts: { label: "Contracts", built: true, note: "Create, send, record deposits; Delete = void" },
  customers: { label: "Customers", built: true },
  production: { label: "Production pipeline", built: true },
  financials: { label: "Invoices & payments", built: true, note: "Add = record deposits" },
  job_costing: { label: "Job costing", built: true, note: "View = see costs and margins on quotes" },
  settings: { label: "Settings", built: true, note: "Users, roles, automations, contract terms, imports" },
  sales_performance: { label: "Sales performance", built: false },
  projects: { label: "Project management", built: false },
  purchasing: { label: "Purchasing", built: false },
  crews: { label: "Crews", built: false },
  financing: { label: "Financing (GoodLeap)", built: false },
  commissions: { label: "Commissions", built: false },
  marketing: { label: "Marketing", built: false },
  communications: { label: "Calls & texts", built: false },
  warranty: { label: "Warranty & service", built: false },
  customer_portal: { label: "Customer portal", built: false },
  automations: { label: "Automations", built: false, note: "Managed in Settings for now" },
  reports: { label: "Reports", built: false },
  ai: { label: "AI assistant", built: false },
  audit_log: { label: "Audit log", built: false },
};

export const ACTION_LABELS: Record<Action, string> = { view: "See", create: "Add", edit: "Edit", approve: "Approve", delete: "Delete", export: "Export" };

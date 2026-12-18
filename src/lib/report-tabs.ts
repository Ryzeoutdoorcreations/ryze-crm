/** Which reports a person can open (no database here, so the menu can use it). */
import { can, type PermissionMap } from "./permissions";

export const REPORT_TABS = {
  sales: "Sales", products: "Products sold", setters: "Setters", sources: "Lead sources", leads: "Lead costs", quality: "Lead quality", ontime: "On time", mod: "MOD calls", money: "Money", production: "Production", profit: "Profit per job", reviews: "Reviews", mine: "My numbers",
} as const;
export type ReportTab = keyof typeof REPORT_TABS;

/** The reports a person can open, in order (Settings > Roles & permissions decides). */
export function reportTabsFor(perms: PermissionMap): ReportTab[] {
  const t: ReportTab[] = [];
  if (can(perms, "reports")) t.push("sales", "products", "setters", "sources", "leads", "quality", "ontime", "mod");
  if (can(perms, "reports_money")) t.push("money");
  if (can(perms, "reports_production")) t.push("production");
  if (can(perms, "reports_profit")) t.push("profit");
  // Reviews (NiceJob): whoever sees the team's sales reports, plus the Marketing Manager.
  if (can(perms, "reports") || can(perms, "marketing", "edit")) t.push("reviews");
  // Someone who already sees the whole team's numbers doesn't need a separate "my numbers" page.
  if (can(perms, "my_reports") && !can(perms, "reports")) t.push("mine");
  return t;
}

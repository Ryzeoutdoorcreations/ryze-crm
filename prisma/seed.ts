import { PrismaClient, PipelineKind } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEFAULT_ROLES } from "../src/lib/permissions";
import { RATE_SHEETS, TIER1_ID, TIER1_NAME, TIER1_ROWS, TIER2_ID, TIER2_NAME, TIER2_ROWS, serviceOf } from "../src/lib/rate-sheet-data";
import { BASE_MATCH, DEFAULT_MATERIALS, DEFAULT_VENDORS, POLY_MATCH } from "../src/lib/purchasing-defaults";
import { APP_REVIEW_EMAIL } from "../src/lib/app-review";
import { withQualifyingNote } from "../src/lib/qualify";
import { restoreDeletedRepSales } from "../src/lib/restore-rep-sales";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { decemberEventRows } from "./events-2026-12";
import { DECEMBER_2026_EXTRAS, DECEMBER_2026_PLACES } from "./events-2026-12-places";

const db = new PrismaClient();

// Sales stages from module 03, plus Rehash as its own stage (David, 2026-11-27).
export const SALES_STAGES = [
  ["new_lead", "New Lead", "#0ea5e9", 2],
  ["contact_attempted", "Contact Attempted", "#06b6d4", 2],
  ["appt_scheduled", "Appointment Scheduled", "#14b8a6", null],
  ["appt_confirmed", "Appointment Confirmed", "#10b981", null],
  ["appt_ran", "Appointment Ran", "#22c55e", 3],
  ["quote_presented", "Quote Presented", "#84cc16", 3],
  ["follow_up", "Follow-Up", "#eab308", 7],
  ["contract_pending", "Contract Pending", "#f59e0b", 3],
  ["financing_pending", "Financing Pending", "#f97316", 5],
  ["deposit_pending", "Deposit Pending", "#fb923c", 3],
  ["schedule_install", "Schedule Install", "#8b5cf6", 2],
  ["rehash", "Rehash", "#a855f7", 14],
  ["closed_won", "Closed Won", "#16a34a", null],
  ["closed_lost", "Closed Lost", "#94a3b8", null],
  ["cancelled", "Cancelled", "#ef4444", null],
] as const;

// Production stages (David's cleanup, 2026-11-27). Keys stay stable; names are what people see.
export const PRODUCTION_STAGES = [
  ["newly_sold", "Scheduled By Rep"], ["to_order", "To Order"], ["intro_call", "Intro call made"], ["pre_production", "Pre-Production"],
  ["materials_pending", "Materials Pending"], ["materials_ordered", "Materials ordered"], ["in_progress", "In Progress"],
  ["on_hold", "On Hold"], ["payment_pending", "Completed/Payment Pending"], ["repairs", "Service Calls"], ["closed_out", "Closed Out"], ["cancelled", "Cancelled"],
] as const;

/** Stages removed in that cleanup, and where their jobs went. Each job's old stage is saved in the setting below. */
const REMOVED_PRODUCTION_STAGES: Record<string, string> = {
  pending_funding: "newly_sold", pending_approvals: "pre_production", ready_to_schedule: "newly_sold",
  scheduled: "newly_sold", quality_control: "payment_pending", punch_list: "payment_pending", completed: "payment_pending",
};

export const LEAD_SOURCES = [
  ["Events", "events"], ["Google LSA", "google"], ["Meta", "meta"], ["Referral", "referral"],
  ["Website", "web"], ["Repeat customer", "referral"], ["Jobber (imported, source unknown)", "other"],
] as const;

async function main() {
  for (const r of DEFAULT_ROLES) {
    // Permissions are edited in Settings > Roles & permissions, so a deploy only creates missing roles and never
    // overwrites them. The owner role always keeps full access so nobody can be locked out.
    await db.role.upsert({ where: { key: r.key }, update: r.key === "owner" ? { permissions: r.permissions } : {},
      create: { key: r.key, name: r.name, description: r.description, permissions: r.permissions, ownRecordsOnly: !!r.ownRecordsOnly } });
  }
  // David's role setup (2026-11-27), applied once. After that, Settings > Roles & permissions is the source of truth.
  if (!(await db.setting.findUnique({ where: { key: "roles.davidSetup" } }))) {
    for (const r of DEFAULT_ROLES) {
      await db.role.update({ where: { key: r.key }, data: { name: r.name, description: r.description, permissions: r.permissions, ownRecordsOnly: !!r.ownRecordsOnly } });
    }
    await db.setting.create({ data: { key: "roles.davidSetup", value: true } });
  }
  for (const [i, [key, name, color, stale]] of SALES_STAGES.entries()) {
    await db.pipelineStage.upsert({ where: { pipeline_key: { pipeline: PipelineKind.SALES, key } },
      update: {}, create: { pipeline: PipelineKind.SALES, key, name, color, order: i, staleAfterDays: stale,
        isWon: key === "closed_won", isLost: key === "closed_lost" || key === "cancelled" } });
  }
  for (const [i, [key, name]] of PRODUCTION_STAGES.entries()) {
    await db.pipelineStage.upsert({ where: { pipeline_key: { pipeline: PipelineKind.PRODUCTION, key } },
      update: {}, create: { pipeline: PipelineKind.PRODUCTION, key, name, order: i,
        // To Order (David 2026-12-01): BBQ islands and pergolas land here to be ordered ahead of the install.
        ...(key === "to_order" ? { color: "#d97706" } : {}),
        isWon: key === "closed_out", isLost: key === "cancelled" } });
  }
  // David's production stage cleanup, applied once: move jobs out of removed stages, drop them, rename and reorder.
  if (!(await db.setting.findUnique({ where: { key: "production.stages2026-11-27" } }))) {
    const all = await db.pipelineStage.findMany({ where: { pipeline: PipelineKind.PRODUCTION } });
    const byKey = new Map(all.map((st) => [st.key, st]));
    const moved: Record<string, string> = {};
    for (const [oldKey, newKey] of Object.entries(REMOVED_PRODUCTION_STAGES)) {
      const from = byKey.get(oldKey), to = byKey.get(newKey);
      if (!from || !to) continue;
      for (const j of await db.job.findMany({ where: { stageId: from.id }, select: { id: true } })) moved[j.id] = oldKey;
      await db.job.updateMany({ where: { stageId: from.id }, data: { stageId: to.id } });
      // Point any automation at the replacement stage so the old one can go.
      await db.automationRule.updateMany({ where: { fromStageId: from.id }, data: { fromStageId: to.id } });
      await db.automationRule.updateMany({ where: { toStageId: from.id }, data: { toStageId: to.id } });
      await db.pipelineStage.delete({ where: { id: from.id } });
    }
    for (const [i, [key, name]] of PRODUCTION_STAGES.entries()) {
      await db.pipelineStage.update({ where: { pipeline_key: { pipeline: PipelineKind.PRODUCTION, key } }, data: { name, order: i } });
    }
    await db.setting.create({ data: { key: "production.stages2026-11-27", value: moved } });
  }
  // Keep production stage names and order in step with the list above (there is no stage editor yet).
  const stageOrder = PRODUCTION_STAGES.map(([key, name]) => `${key}:${name}`).join("|");
  if ((await db.setting.findUnique({ where: { key: "production.stageOrder" } }))?.value !== stageOrder) {
    for (const [i, [key, name]] of PRODUCTION_STAGES.entries()) {
      await db.pipelineStage.updateMany({ where: { pipeline: PipelineKind.PRODUCTION, key }, data: { name, order: i } });
    }
    await db.setting.upsert({ where: { key: "production.stageOrder" }, update: { value: stageOrder }, create: { key: "production.stageOrder", value: stageOrder } });
  }
  // Sales stage order follows the list above (2026-11-28: Schedule Install added after Deposit Pending). Names are left as they are.
  const salesOrder = SALES_STAGES.map(([key]) => key).join("|");
  if ((await db.setting.findUnique({ where: { key: "sales.stageOrder" } }))?.value !== salesOrder) {
    for (const [i, [key]] of SALES_STAGES.entries()) await db.pipelineStage.updateMany({ where: { pipeline: PipelineKind.SALES, key }, data: { order: i } });
    await db.setting.upsert({ where: { key: "sales.stageOrder" }, update: { value: salesOrder }, create: { key: "sales.stageOrder", value: salesOrder } });
  }
  // David (2026-11-28): clear out the crew list imported from Jobber; he adds subcontractors himself. Done once, and
  // only switched off, so past visits keep their names and anyone can be brought back on the Crews page.
  if (!(await db.setting.findUnique({ where: { key: "crews.cleared2026-11-28" } }))) {
    const r = await db.crewMember.updateMany({ where: { active: true }, data: { active: false } });
    await db.setting.create({ data: { key: "crews.cleared2026-11-28", value: { count: r.count } } });
  }
  // David (2026-11-28): card/check deals put 50% down, GoodLeap-financed deals 10%. The old single "suggested deposit"
  // setting had been saved at 50%, which made the GoodLeap option show 50%; set both once to his rule.
  // Sales reps can see the leaderboard (2026-11-29), applied once to the existing Sales Rep role.
  if (!(await db.setting.findUnique({ where: { key: "roles.leaderboard2026-11-29" } }))) {
    const rep = await db.role.findUnique({ where: { key: "sales_rep" } });
    if (rep) {
      const perms = { ...((rep.permissions ?? {}) as Record<string, string[]>) };
      perms.sales_performance = Array.from(new Set([...(perms.sales_performance ?? []), "view"]));
      await db.role.update({ where: { key: "sales_rep" }, data: { permissions: perms } });
    }
    await db.setting.create({ data: { key: "roles.leaderboard2026-11-29", value: true } });
  }
  // David (2026-11-29): the project manager finalizes commissions and sub payouts. Applied once to the existing role.
  // Sales sold before RyzeOS, from the old commission app's leaderboard (David's screenshots, 2026-11-29). Only the reps
  // who are staying (Jordan Britt, Brian Magoka, Matt Sessa, David Ponce) get leaderboard rows; the rest only add to company revenue. "Before November" = all time minus this month.
  // Sits are worked back from deals ÷ close rate. Applied once.
  if (!(await db.setting.findUnique({ where: { key: "sales.carryover2026-11-29" } }))) {
    const oct = new Date("2026-10-31T19:00:00Z"), nov = new Date("2026-11-01T19:00:00Z");
    const note = "Carried over from the old commission app";
    await db.salesCarryover.createMany({ data: [
      { repName: "Jordan Britt", soldOn: oct, revenue: 604253.65, sales: 46, sits: 116, note },
      { repName: "Jordan Britt", soldOn: nov, revenue: 101735.56, sales: 14, sits: 70, note },
      { repName: "Brian Magoka", soldOn: oct, revenue: 199041.31, sales: 23, sits: 105, note },
      { repName: "Brian Magoka", soldOn: nov, revenue: 292564.81, sales: 21, sits: 93, note },
      { repName: "Matt Sessa", soldOn: nov, revenue: 158975.23, sales: 7, sits: 11, note },
      { repName: "David Ponce", soldOn: oct, revenue: 526727.35, sales: 24, sits: 61, note },
      // Reps who've left: their sales still count toward company revenue, but they get no leaderboard row (David 2026-11-29).
      { repName: "Taylor Upshaw", soldOn: oct, revenue: 263532.00, sales: 22, onBoard: false, note },
      { repName: "Taylor Upshaw", soldOn: nov, revenue: 11997.00, sales: 1, onBoard: false, note },
      { repName: "Cameron Owens", soldOn: oct, revenue: 141110.48, sales: 13, onBoard: false, note },
      { repName: "Ricky Ramirez", soldOn: oct, revenue: 105816.24, sales: 12, onBoard: false, note },
      { repName: "Rich Lambert", soldOn: oct, revenue: 6000.00, sales: 1, onBoard: false, note },
    ] });
    await db.setting.create({ data: { key: "sales.carryover2026-11-29", value: true } });
  }
  // David's two sub install rate sheets (2026-11-29), loaded once into sheets that are still empty. Edited in the app after that.
  if (!(await db.setting.findUnique({ where: { key: "rates.loaded2026-11-29" } }))) {
    for (const sh of RATE_SHEETS) {
      const sheet = await db.rateSheet.findUnique({ where: { id: sh.id }, include: { _count: { select: { rates: true } } } });
      if (!sheet) continue;
      const taken = await db.rateSheet.findUnique({ where: { name: sh.name } });
      await db.rateSheet.update({ where: { id: sh.id }, data: { outOfTownCities: sh.outOfTownCities,
        ...(/^Rate sheet \d$/.test(sheet.name) && (!taken || taken.id === sh.id) ? { name: sh.name } : {}) } });
      if (sheet._count.rates) continue;
      await db.installRate.createMany({ data: sh.rows.map(([name, matches, unit, minQty, maxQty, rate, rateOutOfTown], i) => ({
        sheetId: sh.id, name, service: serviceOf(name), matches, unit, minQty, maxQty, rate, rateOutOfTown, order: i })) });
    }
    await db.setting.create({ data: { key: "rates.loaded2026-11-29", value: true } });
  }
  // Pricing Tier 1 (David 2026-12-01): his approved standard sub payout sheet replaces the old "Subcontractor" sheet's rows.
  // Runs after the 2026-11-29 load above; crews already on that sheet stay on it. Applied once.
  if (!(await db.setting.findUnique({ where: { key: "rates.tier1-2026-12-01" } }))) {
    const exists = await db.rateSheet.findUnique({ where: { id: TIER1_ID } });
    const taken = await db.rateSheet.findUnique({ where: { name: TIER1_NAME } });
    if (!exists) await db.rateSheet.create({ data: { id: TIER1_ID, name: taken ? `${TIER1_NAME} (new)` : TIER1_NAME, order: 1 } });
    else if (!taken || taken.id === TIER1_ID) await db.rateSheet.update({ where: { id: TIER1_ID }, data: { name: TIER1_NAME } });
    await db.$transaction([
      db.installRate.deleteMany({ where: { sheetId: TIER1_ID } }),
      db.installRate.createMany({ data: TIER1_ROWS.map(([name, service, matches, unit, minQty, maxQty, rate, rateOutOfTown], i) => ({
        sheetId: TIER1_ID, name, service, matches, unit, minQty, maxQty, rate, rateOutOfTown, order: i })) }),
    ]);
    await db.setting.create({ data: { key: "rates.tier1-2026-12-01", value: { rows: TIER1_ROWS.length } } });
  }
  // Pricing Tier 2 (David, 2026-12-01): the luxury sheet's rows are replaced by his approved Tier 2 sheet. Applied once.
  if (!(await db.setting.findUnique({ where: { key: "rates.tier2-2026-12-01" } }))) {
    const cities = "Tucson, Tuscon, Prescott, Show Low, Showlow, Eloy, Arizona City, Az City, Wickenburg, Wickenburge, Casa Grande, Florence";
    const exists = await db.rateSheet.findUnique({ where: { id: TIER2_ID } });
    const taken = await db.rateSheet.findUnique({ where: { name: TIER2_NAME } });
    if (!exists) await db.rateSheet.create({ data: { id: TIER2_ID, name: taken ? `${TIER2_NAME} (new)` : TIER2_NAME, order: 2, outOfTownCities: cities } });
    else await db.rateSheet.update({ where: { id: TIER2_ID }, data: { ...(!taken || taken.id === TIER2_ID ? { name: TIER2_NAME } : {}), order: 2, outOfTownCities: cities } });
    await db.$transaction([
      db.installRate.deleteMany({ where: { sheetId: TIER2_ID } }),
      db.installRate.createMany({ data: TIER2_ROWS.map(([name, service, matches, unit, minQty, maxQty, rate, rateOutOfTown], i) => ({
        sheetId: TIER2_ID, name, service, matches, unit, minQty, maxQty, rate, rateOutOfTown, order: i })) }),
    ]);
    await db.setting.create({ data: { key: "rates.tier2-2026-12-01", value: { rows: TIER2_ROWS.length } } });
  }
  if (!(await db.setting.findUnique({ where: { key: "roles.commissions2026-11-29" } }))) {
    const pm = await db.role.findUnique({ where: { key: "production_manager" } });
    if (pm) {
      const perms = { ...((pm.permissions ?? {}) as Record<string, string[]>) };
      perms.commissions = Array.from(new Set([...(perms.commissions ?? []), "view", "create", "edit", "approve", "export"]));
      await db.role.update({ where: { key: "production_manager" }, data: { permissions: perms } });
    }
    await db.setting.create({ data: { key: "roles.commissions2026-11-29", value: true } });
  }
  // Events team (2026-11-30): Admin and Office Staff get the new Events area too. Applied once.
  if (!(await db.setting.findUnique({ where: { key: "roles.events2026-11-30" } }))) {
    for (const [key, actions] of [["general_manager", ["view", "create", "edit", "approve", "export"]], ["office", ["view", "create", "edit", "approve", "delete", "export"]]] as const) {
      const role = await db.role.findUnique({ where: { key } });
      if (!role) continue;
      await db.role.update({ where: { key }, data: { permissions: { ...((role.permissions ?? {}) as Record<string, string[]>), events: [...actions] } } });
    }
    await db.setting.create({ data: { key: "roles.events2026-11-30", value: true } });
  }
  // Events areas (David, 2026-12-02: "I don't want the whole team seeing everything"). Roles that run events, plus
  // Marketing Manager, keep seeing every event and the directory; brand ambassadors (See only) now see just the events
  // they're working and no directory. Applied once; after that Settings > Roles & permissions decides.
  if (!(await db.setting.findUnique({ where: { key: "roles.eventsAreas2026-12-02" } }))) {
    for (const role of await db.role.findMany()) {
      const perms = { ...((role.permissions ?? {}) as Record<string, string[]>) };
      if (role.key === "owner") continue; // always full access
      const ev = perms.events ?? [];
      if (!(ev.includes("edit") || (role.key === "marketing_manager" && ev.includes("view")))) continue;
      perms.events_all = ["view"];
      perms.events_directory = ev.includes("edit") ? ev.filter((a) => a !== "approve") : ["view"];
      await db.role.update({ where: { id: role.id }, data: { permissions: perms } });
    }
    await db.setting.create({ data: { key: "roles.eventsAreas2026-12-02", value: true } });
  }
  // Reports (David, 2026-11-30): Owner and Admin see every report; Sales Manager sales, setters and lead sources;
  // Office everything except profit; Production Manager production and profit; reps and setters only their own numbers.
  // Applied once; after that Settings > Roles & permissions decides.
  if (!(await db.setting.findUnique({ where: { key: "roles.reports2026-11-30" } }))) {
    const ALLA = ["view", "create", "edit", "approve", "delete", "export"], NODEL = ["view", "create", "edit", "approve", "export"], VE = ["view", "export"];
    const plan: Record<string, { add: Record<string, string[]>; remove?: string[] }> = {
      general_manager: { add: { reports: NODEL, reports_money: NODEL, reports_production: NODEL, reports_profit: NODEL } },
      sales_manager: { add: { reports: VE }, remove: ["reports_money", "reports_production", "reports_profit"] },
      office: { add: { reports: ALLA, reports_money: ALLA, reports_production: ALLA }, remove: ["reports_profit"] },
      production_manager: { add: { reports_production: VE, reports_profit: VE }, remove: ["reports", "reports_money"] },
      sales_rep: { add: { my_reports: ["view"] }, remove: ["reports", "reports_money", "reports_production", "reports_profit"] },
      setter: { add: { my_reports: ["view"] }, remove: ["reports", "reports_money", "reports_production", "reports_profit"] },
    };
    for (const [key, p] of Object.entries(plan)) {
      const role = await db.role.findUnique({ where: { key } });
      if (!role) continue;
      const perms = { ...((role.permissions ?? {}) as Record<string, string[]>) };
      for (const m of p.remove ?? []) delete perms[m];
      Object.assign(perms, p.add);
      await db.role.update({ where: { key }, data: { permissions: perms } });
    }
    await db.setting.create({ data: { key: "roles.reports2026-11-30", value: true } });
  }
  // Pergola install pipeline (David, 2026-12-02): Admin, Office Staff and the Production Manager run the pergola board
  // (Approve = every install, pick the installer). The Pergola Installer role is made above from DEFAULT_ROLES. Applied once.
  if (!(await db.setting.findUnique({ where: { key: "roles.pergola2026-12-02" } }))) {
    const ALLA = ["view", "create", "edit", "approve", "delete", "export"], NODEL = ["view", "create", "edit", "approve", "export"];
    for (const [key, actions] of [["general_manager", NODEL], ["office", ALLA], ["production_manager", ALLA]] as const) {
      const role = await db.role.findUnique({ where: { key } });
      if (!role) continue;
      await db.role.update({ where: { key }, data: { permissions: { ...((role.permissions ?? {}) as Record<string, string[]>), pergola: [...actions] } } });
    }
    // Pergolas now have their own pipeline (and their PO is drafted at signing), so they no longer send the project to
    // To Order; BBQ islands / outdoor kitchens still do. David can tick Pergolas again in Settings > Automations.
    const sw = await db.setting.findUnique({ where: { key: "automations.soldWith" } });
    if (Array.isArray(sw?.value)) {
      const rules = (sw.value as { styles?: string[] }[]).map((r) => ({ ...r, styles: (r.styles ?? []).filter((k) => k !== "pergolas") }));
      await db.setting.update({ where: { key: "automations.soldWith" }, data: { value: rules } });
    }
    await db.setting.create({ data: { key: "roles.pergola2026-12-02", value: true } });
  }
  // David (2026-11-29): everyone on the team can ask the AI assistant. Applied once; turn it off per role in Settings > Roles.
  if (!(await db.setting.findUnique({ where: { key: "roles.ai2026-11-29" } }))) {
    for (const role of await db.role.findMany()) {
      const perms = { ...((role.permissions ?? {}) as Record<string, string[]>) };
      perms.ai = Array.from(new Set([...(perms.ai ?? []), "view"]));
      await db.role.update({ where: { id: role.id }, data: { permissions: perms } });
    }
    await db.setting.create({ data: { key: "roles.ai2026-11-29", value: true } });
  }
  if (!(await db.setting.findUnique({ where: { key: "contracts.deposits2026-11-28" } }))) {
    for (const [key, value] of [["contracts.depositPercent", 10], ["contracts.cashDepositPercent", 50]] as const)
      await db.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
    await db.setting.create({ data: { key: "contracts.deposits2026-11-28", value: true } });
  }
  // David (2026-11-28) rewrote "What happens next"; put his wording in once, over whatever was saved before.
  if (!(await db.setting.findUnique({ where: { key: "proposal.timeline2026-11-28" } }))) {
    const value = "Sign & deposit | Today | Your rep picks your install date with you.\nWelcome call | Within 2 days | Our project team calls to introduce themselves and go over next steps.\nPre-production | Before install | Your materials are ordered and sent to your home, typically the day before install (sometimes up to 2 days before).\nInstall | Your install date | Our crew builds your project.\nFinalized project | Install complete | Our crew walks your project with you to make sure everything is perfect."; // same as SETTING_DEFAULTS in src/lib/settings.ts
    await db.setting.upsert({ where: { key: "proposal.timeline" }, update: { value }, create: { key: "proposal.timeline", value } });
    await db.setting.create({ data: { key: "proposal.timeline2026-11-28", value: true } });
  }
  for (const [name, channel] of LEAD_SOURCES) {
    await db.leadSource.upsert({ where: { name }, update: {}, create: { name, channel } });
  }
  // Starter automation (David, 2026-11-27): a quote with no reply for 72 hours goes to Rehash. Added once, so
  // pausing or deleting it on the Automations page sticks.
  if (!(await db.setting.findUnique({ where: { key: "automations.seeded" } }))) {
    const [from, to] = await Promise.all(["quote_presented", "rehash"].map((key) =>
      db.pipelineStage.findUniqueOrThrow({ where: { pipeline_key: { pipeline: PipelineKind.SALES, key } } })));
    await db.automationRule.create({ data: { name: "No reply 72 hours after the quote → Rehash", fromStageId: from.id, toStageId: to.id, hours: 72 } });
    await db.setting.create({ data: { key: "automations.seeded", value: true } });
  }
  // Apple's App Review login for the iPhone/iPad app (src/lib/app-review.ts). Its password follows APP_REVIEW_PASSWORD;
  // removing the variable switches the account off.
  {
    const reviewPassword = process.env.APP_REVIEW_PASSWORD?.trim();
    const existing = await db.user.findUnique({ where: { email: APP_REVIEW_EMAIL } });
    if (reviewPassword && reviewPassword.length >= 10) {
      const rep = await db.role.findUniqueOrThrow({ where: { key: "sales_rep" } });
      const passwordHash = existing && (await bcrypt.compare(reviewPassword, existing.passwordHash)) ? existing.passwordHash : await bcrypt.hash(reviewPassword, 10);
      await db.user.upsert({ where: { email: APP_REVIEW_EMAIL },
        update: { passwordHash, roleId: rep.id, active: true, deletedAt: null, mustChangePassword: false },
        create: { name: "Apple App Review", email: APP_REVIEW_EMAIL, passwordHash, roleId: rep.id } });
    } else if (existing?.active) {
      await db.user.update({ where: { id: existing.id }, data: { active: false } });
    }
  }
  const ownerEmail = process.env.SEED_OWNER_EMAIL?.trim().toLowerCase();
  const ownerPassword = process.env.SEED_OWNER_PASSWORD?.trim();
  if (!ownerEmail || !ownerPassword || ownerPassword.length < 10) {
    console.log(`Seeded roles, stages and lead sources. No owner login created: SEED_OWNER_EMAIL ${ownerEmail ? "is set" : "is MISSING"}, SEED_OWNER_PASSWORD ${!ownerPassword ? "is MISSING" : ownerPassword.length < 10 ? "is shorter than 10 characters" : "is set"}.`);
    return;
  }
  const owner = await db.role.findUniqueOrThrow({ where: { key: "owner" } });
  // The owner's password is reset only when SEED_OWNER_PASSWORD itself changes in Netlify, so a password the owner
  // sets under My account survives later deploys, and changing the variable is still the way back in if it's lost.
  const seen = await db.setting.findUnique({ where: { key: "seed.ownerPassword" } });
  const changed = !seen || typeof seen.value !== "string" || !(await bcrypt.compare(`${ownerEmail}:${ownerPassword}`, seen.value));
  const existing = await db.user.findUnique({ where: { email: ownerEmail } });
  if (!existing) {
    await db.user.create({ data: { name: "Owner", email: ownerEmail, passwordHash: await bcrypt.hash(ownerPassword, 10), roleId: owner.id } });
  } else {
    await db.user.update({ where: { id: existing.id }, data: { roleId: owner.id, active: true,
      ...(changed ? { passwordHash: await bcrypt.hash(ownerPassword, 10), mustChangePassword: false } : {}) } });
  }
  if (changed) {
    const marker = await bcrypt.hash(`${ownerEmail}:${ownerPassword}`, 10);
    await db.setting.upsert({ where: { key: "seed.ownerPassword" }, update: { value: marker }, create: { key: "seed.ownerPassword", value: marker } });
  }
  // Team messaging starts with a #general channel for everyone (once; after that, channels are managed in Messages).
  // Vendors and base materials for purchase orders (David, 2026-11-29). Once only, so his edits in Settings stay.
  if (!(await db.setting.findUnique({ where: { key: "purchasing.seeded2026-11-29" } }))) {
    for (const v of DEFAULT_VENDORS) await db.vendor.upsert({ where: { name: v.name }, update: {}, create: v });
    if (!(await db.baseMaterial.count())) {
      for (const [i, { vendor, ...m }] of DEFAULT_MATERIALS.entries())
        await db.baseMaterial.create({ data: { ...m, order: i, vendorId: (await db.vendor.findUnique({ where: { name: vendor } }))?.id ?? null } });
    }
    await db.setting.create({ data: { key: "purchasing.seeded2026-11-29", value: true } });
  }
  // David 2026-11-29 10:43: 1/4 minus is the only base material, 1 ton per 110 sq ft of turf/paver installation lines.
  if (!(await db.setting.findUnique({ where: { key: "purchasing.stage1-2026-11-29" } }))) {
    await db.baseMaterial.updateMany({ where: { name: "1/4 minus (base)" }, data: { amount: 1, perQty: 110, perUnit: "sq ft", matchText: BASE_MATCH } });
    await db.baseMaterial.updateMany({ where: { name: { in: ["Infill sand", "Polymer sand"] } }, data: { active: false } });
    // Infill is now ordered as a product off the quote, so the vendor words stop skipping it (only if David hasn't edited them).
    for (const v of DEFAULT_VENDORS)
      await db.vendor.updateMany({ where: { name: v.name, supplies: { endsWith: "-infill, -sand" } }, data: { supplies: v.supplies } });
    await db.setting.create({ data: { key: "purchasing.stage1-2026-11-29", value: true } });
  }
  // David 2026-11-29: a "Misc." vendor for anything bought somewhere else (no email; the PM prints or shares the PDF).
  if (!(await db.setting.findUnique({ where: { key: "purchasing.misc2026-11-29" } }))) {
    await db.vendor.upsert({ where: { name: "Misc." }, update: {}, create: { name: "Misc.", notes: "Anything bought from other suppliers" } });
    await db.setting.create({ data: { key: "purchasing.misc2026-11-29", value: true } });
  }
  // David 2026-12-15: 1 ton of 1/4 minus (from Ewing) per 100 sq ft of turf/paver install; infill comes from TurfHub (T-Cool)
  // and No Limit Turf (silica), which is added if it isn't in the vendor list yet. Once only, so later edits in Settings stay.
  if (!(await db.setting.findUnique({ where: { key: "purchasing.baseInfill2026-12-15" } }))) {
    const findOrMake = async (word: string, name: string) =>
      (await db.vendor.findFirst({ where: { name: { contains: word, mode: "insensitive" } }, orderBy: { active: "desc" } }))
      ?? (await db.vendor.create({ data: { name } }));
    const ewing = await findOrMake("ewing", "Ewing Landscape Products");
    await findOrMake("no limit", "No Limit Turf");
    if (!(await db.vendor.findFirst({ where: { name: { contains: "turfhub", mode: "insensitive" } } })) && !(await db.vendor.findFirst({ where: { name: { contains: "turf hub", mode: "insensitive" } } })))
      await db.vendor.create({ data: { name: "TurfHub" } });
    const base = await db.baseMaterial.updateMany({ where: { name: { contains: "1/4 minus", mode: "insensitive" } },
      data: { amount: 1, perQty: 100, perUnit: "sq ft", orderUnit: "ton", rounding: "up", vendorId: ewing.id, active: true } });
    if (!base.count) {
      const { vendor: _v, ...m } = DEFAULT_MATERIALS[0];
      await db.baseMaterial.create({ data: { ...m, vendorId: ewing.id } });
    }
    // Pavers: 1 bag of gray polymer sand per 110 sq ft of paver install, rounded up (David 2026-12-15). Vendor: Ewing for now.
    const poly = { name: "Gray polymer sand", matchText: POLY_MATCH, amount: 1, orderUnit: "bag", perQty: 110, perUnit: "sq ft", rounding: "up", vendorId: ewing.id, active: true, variants: null };
    const hadPoly = await db.baseMaterial.updateMany({ where: { name: { contains: "polymer sand", mode: "insensitive" } }, data: poly });
    if (!hadPoly.count) await db.baseMaterial.create({ data: { ...poly, order: 1 } });
    await db.setting.create({ data: { key: "purchasing.baseInfill2026-12-15", value: true } });
  }
  // David 2026-12-15: the PO says just "1/4 minus base".
  if (!(await db.setting.findUnique({ where: { key: "purchasing.baseName2026-12-15" } }))) {
    await db.baseMaterial.updateMany({ where: { name: "1/4 minus (base)" }, data: { name: "1/4 minus base" } });
    await db.setting.create({ data: { key: "purchasing.baseName2026-12-15", value: true } });
  }
  // David 2026-11-29: service calls replace the Repairs column. Rename it, and turn the repairs already there into service calls.
  if (!(await db.setting.findUnique({ where: { key: "warranty.serviceCalls2026-11-29" } }))) {
    const stage = await db.pipelineStage.findUnique({ where: { pipeline_key: { pipeline: PipelineKind.PRODUCTION, key: "repairs" } } });
    if (stage) {
      if (stage.name === "Repairs") await db.pipelineStage.update({ where: { id: stage.id }, data: { name: "Service Calls" } });
      const jobs = await db.job.findMany({ where: { stageId: stage.id, serviceCall: { is: null } }, orderBy: { createdAt: "asc" },
        select: { id: true, title: true, customerId: true, createdAt: true, projectManagerId: true,
          activities: { where: { type: "job_note" }, orderBy: { occurredAt: "asc" }, take: 1, select: { body: true } } } });
      let n = (await db.serviceCall.aggregate({ _max: { number: true } }))._max.number ?? 0;
      for (const j of jobs) {
        const issue = j.activities[0]?.body?.trim() || j.title?.replace(/^Repair:\s*/i, "").trim() || "Repair (moved from the Repairs column)";
        await db.serviceCall.create({ data: { number: ++n, customerId: j.customerId, jobId: j.id, issue, createdAt: j.createdAt, createdById: j.projectManagerId } });
      }
    }
    await db.setting.create({ data: { key: "warranty.serviceCalls2026-11-29", value: true } });
  }
  if (!(await db.setting.findUnique({ where: { key: "messages.seeded" } }))) {
    if (!(await db.chatChannel.count({ where: { kind: "channel" } }))) {
      await db.chatChannel.create({ data: { kind: "channel", name: "general", visibility: "team", description: "Company-wide news and questions" } });
    }
    await db.setting.create({ data: { key: "messages.seeded", value: true } });
  }
  // David's Independent Sales Rep onboarding packet (2026-12-03): new Sales Rep logins fill it out and e-sign it first.
  if (!(await db.setting.findUnique({ where: { key: "onboarding.salesRep2026-12-03" } }))) {
    const dir = join(__dirname, "onboarding", "sales-rep");
    if (existsSync(join(dir, "packet.pdf"))) {
      const pdf = readFileSync(join(dir, "packet.pdf"));
      const layout = JSON.parse(readFileSync(join(dir, "layout.json"), "utf8"));
      const sizes = JSON.parse(readFileSync(join(dir, "sizes.json"), "utf8")) as [number, number][];
      await db.onboardingPacket.create({ data: {
        name: "Independent Sales Rep", roleKeys: ["sales_rep"], pdf, pdfSha256: createHash("sha256").update(pdf).digest("hex"),
        pageCount: sizes.length, pageSizes: sizes, layout,
        pages: { create: sizes.map((_, i) => ({ page: i + 1, mime: "image/jpeg", data: readFileSync(join(dir, `page-${String(i + 1).padStart(2, "0")}.jpg`)) })) } } });
    }
    await db.setting.create({ data: { key: "onboarding.salesRep2026-12-03", value: true } });
  }
  // 2026-12-03: David asked for "SSN or EIN" on the Sales Rep packet. Refresh the seeded packet's questions from the file
  // (the PDF and pages are unchanged; signed copies already made aren't touched).
  if (!(await db.setting.findUnique({ where: { key: "onboarding.salesRepEin2026-12-03" } }))) {
    const file = join(__dirname, "onboarding", "sales-rep", "layout.json");
    if (existsSync(file)) await db.onboardingPacket.updateMany({ where: { name: "Independent Sales Rep", roleKeys: { has: "sales_rep" } }, data: { layout: JSON.parse(readFileSync(file, "utf8")) } });
    await db.setting.create({ data: { key: "onboarding.salesRepEin2026-12-03", value: true } });
  }
  // David's Subcontractor Agreement + W-9 + direct deposit (ACH) packet (2026-12-16): sub crews sign it before RyzeOS opens.
  // Production deploys only, so a deploy preview doesn't turn it on before David merges.
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "onboarding.subcontractor2026-12-16" } }))) {
    const dir = join(__dirname, "onboarding", "subcontractor");
    if (existsSync(join(dir, "packet.pdf")) && !(await db.onboardingPacket.findFirst({ where: { name: "Subcontractor Agreement" } }))) {
      const pdf = readFileSync(join(dir, "packet.pdf"));
      const layout = JSON.parse(readFileSync(join(dir, "layout.json"), "utf8"));
      const sizes = JSON.parse(readFileSync(join(dir, "sizes.json"), "utf8")) as [number, number][];
      await db.onboardingPacket.create({ data: {
        name: "Subcontractor Agreement", roleKeys: ["installer"], pdf, pdfSha256: createHash("sha256").update(pdf).digest("hex"),
        pageCount: sizes.length, pageSizes: sizes, layout,
        pages: { create: sizes.map((_, i) => ({ page: i + 1, mime: "image/jpeg", data: readFileSync(join(dir, `page-${String(i + 1).padStart(2, "0")}.jpg`)) })) } } });
    }
    await db.setting.create({ data: { key: "onboarding.subcontractor2026-12-16", value: true } });
  }
  // David's new sales rep agreement (2026-12-30): tiered commission in the agreement itself, no separate addendum or checklist.
  // New Sales Rep logins get it instead of the old packet. The old one is turned off, not deleted, because signed copies point to it.
  // Current reps' amendment is added with no role, so nobody gets it until an owner sends it. Production deploys only.
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "onboarding.salesRep2027" } }))) {
    const packetData = (folder: string) => {
      const dir = join(__dirname, "onboarding", folder);
      const pdf = readFileSync(join(dir, "packet.pdf")), sizes = JSON.parse(readFileSync(join(dir, "sizes.json"), "utf8")) as [number, number][];
      return { pdf, pdfSha256: createHash("sha256").update(pdf).digest("hex"), pageCount: sizes.length, pageSizes: sizes, layout: JSON.parse(readFileSync(join(dir, "layout.json"), "utf8")),
        pages: { create: sizes.map((_, i) => ({ page: i + 1, mime: "image/jpeg", data: readFileSync(join(dir, `page-${String(i + 1).padStart(2, "0")}.jpg`)) })) } };
    };
    const rep = packetData("sales-rep-2027"), amendment = packetData("commission-amendment");
    await db.$transaction(async (tx) => {
      const old = await tx.onboardingPacket.findMany({ where: { name: "Independent Sales Rep", roleKeys: { has: "sales_rep" } }, select: { id: true } });
      const made = await tx.onboardingPacket.create({ data: { name: "Sales Rep Agreement 2027", roleKeys: ["sales_rep"], ...rep }, select: { id: true } });
      await tx.onboardingPacket.create({ data: { name: "Commission Amendment", roleKeys: [], ...amendment } });
      const ids = old.map((p) => p.id);
      await tx.onboardingPacket.updateMany({ where: { id: { in: ids } }, data: { active: false } });
      // Anyone partway through the old packet signs the new terms instead: typed answers stay, signatures start over.
      await tx.onboardingSubmission.updateMany({ where: { packetId: { in: ids }, status: "pending" }, data: { packetId: made.id, signedFields: {}, step: 0 } });
      await tx.setting.create({ data: { key: "onboarding.salesRep2027", value: true } });
    }, { timeout: 60_000 });
  }
  // David's December 2026 events list (2026-12-03, the corrected one), with costs for cost per lead. Production deploys only, so a deploy
  // preview doesn't add them before David merges. Skips any event already on that day with the same name.
  // Booth breakdown (David 2026-12-10): 15 minutes after closing, then auto clock-out. Applied once; Settings › Events after that.
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "events.breakdown15" } }))) {
    await db.setting.upsert({ where: { key: "events.closeGraceMinutes" }, update: { value: 15 }, create: { key: "events.closeGraceMinutes", value: 15 } });
    await db.setting.create({ data: { key: "events.breakdown15", value: true } });
  }
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "events.december2026" } }))) {
    for (const row of decemberEventRows()) {
      if (await db.event.findFirst({ where: { name: { equals: row.name, mode: "insensitive" }, startDay: row.startDay } })) continue;
      await db.event.create({ data: { ...row, status: "confirmed", notes: "Added from David's December 2026 events list." } });
    }
    await db.setting.create({ data: { key: "events.december2026", value: true } });
  }
  // Hours and addresses for those December events, from the events team's Google calendar (David, 2026-12-03).
  // The hourly automations then look up each new address so clock-in and auto clock-out work.
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "events.december2026Places" } }))) {
    for (const [name, p] of Object.entries(DECEMBER_2026_PLACES)) {
      const events = await db.event.findMany({ where: { name, startDay: { gte: "2026-12-01", lte: "2026-12-31" } } });
      for (const ev of events) {
        const [opensAt, closesAt] = p.hours?.[ev.startDay] ?? [p.opensAt ?? ev.opensAt, p.closesAt ?? ev.closesAt];
        const moved = (p.street ?? null) !== ev.street || (p.city ?? ev.city) !== ev.city || (p.zip ?? ev.zip) !== ev.zip;
        await db.event.update({ where: { id: ev.id }, data: {
          opensAt, closesAt, venue: p.venue ?? ev.venue, street: p.street ?? ev.street, city: p.city ?? ev.city, zip: p.zip ?? ev.zip,
          ...(moved && ev.locationSource !== "device" ? { latitude: null, longitude: null, locationSource: null } : {}),
        } });
      }
    }
    await db.setting.create({ data: { key: "events.december2026Places", value: true } });
  }
  // The events on that Google calendar that weren't on David's cost list, with no cost yet (David, 2026-12-03).
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "events.december2026Extras" } }))) {
    for (const { name, days, hours: _h, ...p } of DECEMBER_2026_EXTRAS) {
      for (const day of days) {
        if (await db.event.findFirst({ where: { name: { equals: name, mode: "insensitive" }, startDay: day } })) continue;
        await db.event.create({ data: { name, startDay: day, endDay: day, status: "confirmed", venue: p.venue ?? null, street: p.street ?? null,
          city: p.city ?? null, zip: p.zip ?? null, opensAt: p.opensAt ?? "09:00", closesAt: p.closesAt ?? "17:00",
          notes: "Added from the events Google calendar. Cost still to fill in." } });
      }
    }
    await db.setting.create({ data: { key: "events.december2026Extras", value: true } });
  }
  // David chose "Follow Google calendar" (2026-12-03) where it and his December list disagreed: drop the dates Google
  // doesn't have, move Dove Mountain to Sunday, and re-split each month's cost over the dates left. An event that
  // already has shifts, clock-ins or leads is kept, and a cost someone already changed by hand is left alone.
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "events.december2026GoogleDates" } }))) {
    const drop: [string, string][] = [["Litchfield Farmers Market", "2026-12-12"], ["Desert West Market", "2026-12-26"], ["Neon Moon Market", "2026-12-26"], ["Desert West DH Farms", "2026-12-27"]];
    for (const [name, day] of drop) {
      const ev = await db.event.findFirst({ where: { name, startDay: day }, include: { _count: { select: { shifts: true, timeEntries: true, opportunities: true } } } });
      if (ev && !ev._count.shifts && !ev._count.timeEntries && !ev._count.opportunities) await db.event.delete({ where: { id: ev.id } });
    }
    await db.event.updateMany({ where: { name: "Dove Mountain Market", startDay: "2026-12-12" }, data: { startDay: "2026-12-13", endDay: "2026-12-13" } });
    // [name, cost per date as first loaded, cost per date now]
    const resplit: [string, number, number][] = [["Litchfield Farmers Market", 18.75, 25], ["Desert West Market", 90, 120], ["Neon Moon Market", 60, 80], ["Desert West DH Farms", 93.75, 125]];
    for (const [name, was, now] of resplit) {
      await db.event.updateMany({ where: { name, startDay: { gte: "2026-12-01", lte: "2026-12-31" }, cost: was }, data: { cost: now } });
    }
    await db.setting.create({ data: { key: "events.december2026GoogleDates", value: true } });
  }
  // Qualifying in the appointment notes (Ron + David, 2026-12-09): upcoming sales appointments booked before this get the
  // "Qualifying:" line too. Once, in production.
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "appointments.qualifyingNotesBackfill" } }))) {
    const appts = await db.appointment.findMany({ where: { type: "sales", status: { in: ["scheduled", "confirmed"] }, startAt: { gte: new Date(Date.now() - 86_400_000) }, opportunityId: { not: null } },
      select: { id: true, notes: true, opportunity: { select: { qualTimeline: true, qualBudget: true, qualDecisionMakers: true, qualProjects: true, qualHomeowner: true, qualFinancing: true } } } });
    for (const a of appts) {
      if (!a.opportunity) continue;
      const notes = withQualifyingNote(a.notes, a.opportunity);
      if (notes !== (a.notes ?? null)) await db.appointment.update({ where: { id: a.id }, data: { notes } });
    }
    await db.setting.create({ data: { key: "appointments.qualifyingNotesBackfill", value: true } });
  }
  // Every call and text counts as a try (Ron + David, 2026-12-10). Texts the team already sent to leads still being worked
  // become tries once (one per 30-minute burst, automatic messages left out). Calls tapped before this weren't recorded, so
  // they can't be added back. Once, in production.
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "leads.textTriesBackfill" } }))) {
    const BURST = 30 * 60_000;
    const attempted = await db.pipelineStage.findUnique({ where: { pipeline_key: { pipeline: "SALES", key: "contact_attempted" } } });
    const opps = await db.opportunity.findMany({ where: { stage: { key: { in: ["new_lead", "contact_attempted"] } }, customer: { isTest: false } },
      select: { id: true, customerId: true, createdAt: true, firstContactAt: true, setterId: true, stage: { select: { key: true } } } });
    for (const o of opps) {
      const texts = await db.textMessage.findMany({ where: { customerId: o.customerId, direction: "out", userId: { not: null }, sentAt: { gte: o.createdAt } }, orderBy: { sentAt: "asc" }, select: { body: true, sentAt: true, userId: true } });
      if (!texts.length) continue;
      const auto = new Set((await db.customerMessage.findMany({ where: { customerId: o.customerId }, select: { body: true } })).map((m) => m.body.trim()));
      const logged = (await db.activity.findMany({ where: { opportunityId: o.id, type: "contact_attempt", body: { startsWith: "Sent a text" } }, select: { occurredAt: true } })).map((a) => a.occurredAt.getTime());
      let last = -Infinity, added = 0, first: Date | null = null;
      for (const t of texts) {
        if (auto.has(t.body.trim())) continue;
        const at = t.sentAt.getTime();
        if (at - last < BURST || logged.some((l) => Math.abs(l - at) < BURST)) { last = Math.max(last, at); continue; }
        await db.activity.create({ data: { type: "contact_attempt", body: "Sent a text", customerId: o.customerId, opportunityId: o.id, userId: t.userId, occurredAt: t.sentAt } });
        last = at; added++; first ??= t.sentAt;
      }
      if (added && first) await db.opportunity.update({ where: { id: o.id }, data: { firstContactAt: o.firstContactAt ?? first, setterId: o.setterId ?? texts[0].userId,
        ...(o.stage.key === "new_lead" && attempted ? { stageId: attempted.id, stageEnteredAt: new Date() } : {}) } });
    }
    await db.setting.create({ data: { key: "leads.textTriesBackfill", value: true } });
  }
  // Deleting a rep used to take their name off deals that were signed but not won yet (David 2026-12-23). Put it back. Once, in production.
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "users.deletedRepSalesRestored" } }))) {
    const deals = await restoreDeletedRepSales(db);
    await db.setting.create({ data: { key: "users.deletedRepSalesRestored", value: { deals } } });
    console.log(`Put deleted reps back on ${deals.length} signed deal(s)`);
  }
  // Commission paydays are every other Friday and the next one is January 8, not January 1 (David 2026-12-30). Fix a saved
  // "every week" schedule and move unpaid rep commissions already set for January 1. Once, in production.
  if (process.env.CONTEXT === "production" && !(await db.setting.findUnique({ where: { key: "commissions.paydayJan8" } }))) {
    const put = (key: string, value: string | number) => db.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
    const [moved] = await db.$transaction([
      db.payout.updateMany({ where: { kind: "rep", paidAt: null, payDate: { gte: new Date("2027-01-01T00:00:00-07:00"), lt: new Date("2027-01-02T00:00:00-07:00") } },
        data: { payDate: new Date("2027-01-08T12:00:00-07:00") } }),
      put("commissions.payWeekday", 5), put("commissions.payFrequency", "biweekly"), put("commissions.payAnchor", "2027-01-08"),
    ]);
    await db.setting.create({ data: { key: "commissions.paydayJan8", value: { moved: moved.count } } });
    console.log(`Commission payday set to every other Friday from January 8; moved ${moved.count} commission(s)`);
  }
  console.log("Seeded roles, stages, lead sources and owner login", ownerEmail);
}

main().finally(() => db.$disconnect());

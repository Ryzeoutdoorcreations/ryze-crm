import { PrismaClient, PipelineKind } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEFAULT_ROLES } from "../src/lib/permissions";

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
  ["rehash", "Rehash", "#a855f7", 14],
  ["closed_won", "Closed Won", "#16a34a", null],
  ["closed_lost", "Closed Lost", "#94a3b8", null],
  ["cancelled", "Cancelled", "#ef4444", null],
] as const;

// Production stages from module 08.
export const PRODUCTION_STAGES = [
  ["newly_sold", "Newly Sold"], ["pending_funding", "Pending Funding"], ["pre_production", "Pre-Production"],
  ["pending_approvals", "Pending Approvals"], ["materials_pending", "Materials Pending"], ["ready_to_schedule", "Ready to Schedule"],
  ["scheduled", "Scheduled"], ["in_progress", "In Progress"], ["on_hold", "On Hold"], ["quality_control", "Quality Control"],
  ["punch_list", "Punch List"], ["completed", "Completed"], ["payment_pending", "Payment Pending"], ["closed_out", "Closed Out"],
  ["cancelled", "Cancelled"],
] as const;

export const LEAD_SOURCES = [
  ["Events", "events"], ["Google LSA", "google"], ["Meta", "meta"], ["Referral", "referral"],
  ["Website", "web"], ["Repeat customer", "referral"], ["Jobber (imported, source unknown)", "other"],
] as const;

async function main() {
  for (const r of DEFAULT_ROLES) {
    // Permissions are edited in Settings > Roles & permissions, so a deploy only creates missing roles and never
    // overwrites them. The owner role always keeps full access so nobody can be locked out.
    await db.role.upsert({ where: { key: r.key }, update: r.key === "owner" ? { permissions: r.permissions } : {},
      create: { key: r.key, name: r.name, description: r.description, permissions: r.permissions } });
  }
  // David calls the install crews "Field Crew" (2026-11-27).
  await db.role.updateMany({ where: { key: "installer", name: "Installation Crew" }, data: { name: "Field Crew" } });
  for (const [i, [key, name, color, stale]] of SALES_STAGES.entries()) {
    await db.pipelineStage.upsert({ where: { pipeline_key: { pipeline: PipelineKind.SALES, key } },
      update: {}, create: { pipeline: PipelineKind.SALES, key, name, color, order: i, staleAfterDays: stale,
        isWon: key === "closed_won", isLost: key === "closed_lost" || key === "cancelled" } });
  }
  for (const [i, [key, name]] of PRODUCTION_STAGES.entries()) {
    await db.pipelineStage.upsert({ where: { pipeline_key: { pipeline: PipelineKind.PRODUCTION, key } },
      update: {}, create: { pipeline: PipelineKind.PRODUCTION, key, name, order: i,
        isWon: key === "closed_out", isLost: key === "cancelled" } });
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
  const ownerEmail = process.env.SEED_OWNER_EMAIL?.trim().toLowerCase();
  const ownerPassword = process.env.SEED_OWNER_PASSWORD?.trim();
  if (!ownerEmail || !ownerPassword || ownerPassword.length < 10) {
    console.log(`Seeded roles, stages and lead sources. No owner login created: SEED_OWNER_EMAIL ${ownerEmail ? "is set" : "is MISSING"}, SEED_OWNER_PASSWORD ${!ownerPassword ? "is MISSING" : ownerPassword.length < 10 ? "is shorter than 10 characters" : "is set"}.`);
    return;
  }
  const owner = await db.role.findUniqueOrThrow({ where: { key: "owner" } });
  // The owner's password always follows SEED_OWNER_PASSWORD, so changing it in Netlify and redeploying resets the login.
  const passwordHash = await bcrypt.hash(ownerPassword, 10);
  await db.user.upsert({ where: { email: ownerEmail }, update: { passwordHash, roleId: owner.id, active: true },
    create: { name: "Owner", email: ownerEmail, passwordHash, roleId: owner.id } });
  console.log("Seeded roles, stages, lead sources and owner login", ownerEmail);
}

main().finally(() => db.$disconnect());

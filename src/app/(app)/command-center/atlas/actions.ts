"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCommandCenter } from "@/lib/command-center/access";
import { activePolicy, rollbackPolicy, savePolicy } from "@/lib/atlas/policy-store";
import type { AtlasPolicy, Priority } from "@/lib/atlas/policy";

const num = (f: FormData, k: string) => { const v = String(f.get(k) ?? "").trim(); return v === "" ? NaN : Number(v); };
const ids = (f: FormData, k: string) => f.getAll(k).map(String).filter(Boolean);
const back = (q: Record<string, string>) => redirect(`/command-center/atlas/policy?${new URLSearchParams(q)}`);

/** Save the ATLAS policy as a new version (Owner only; validated; audited). Feature flags can't be switched on here. */
export async function savePolicyAction(f: FormData) {
  const { user } = await requireCommandCenter();
  const { policy: cur } = await activePolicy();
  const ack = {} as Record<Priority, number>;
  for (const p of ["P1", "P2", "P3", "P4", "P5"] as const) ack[p] = p === "P1" ? 0 : num(f, `ack.${p}`);
  const policy: AtlasPolicy = {
    margin: { excellent: num(f, "m.excellent"), healthy: num(f, "m.healthy"), atRisk: num(f, "m.atRisk"), highRisk: num(f, "m.highRisk"),
      erosionTargetPts: num(f, "m.erosion"), reconcileBusinessDays: num(f, "m.reconcile") },
    readiness: { conditional: num(f, "r.conditional"), atRisk: num(f, "r.atRisk"),
      auditHoursBefore: String(f.get("r.audit") ?? "").split(/[,\s]+/).filter(Boolean).map(Number) },
    sla: { salesDocsHours: num(f, "s.salesDocs"), handoffReviewHours: num(f, "s.handoff"), minorCorrectionHours: num(f, "s.minor"),
      majorCorrectionDays: num(f, "s.major"), welcomeDays: num(f, "s.welcome"), acceptanceDays: num(f, "s.acceptance") },
    ack,
    calendar: { workdays: f.getAll("c.days").map(Number), start: String(f.get("c.start") ?? ""), end: String(f.get("c.end") ?? ""),
      holidays: String(f.get("c.holidays") ?? "").split(/[,\s]+/).filter(Boolean) },
    roster: { productionManagerIds: ids(f, "ro.pm"), backupIds: ids(f, "ro.backup"), ceoIds: ids(f, "ro.ceo") },
    flags: cur.flags,
  };
  const r = await savePolicy(policy, String(f.get("reason") ?? ""), { id: user.id, name: user.name }, Number(f.get("basedOn")));
  revalidatePath("/command-center/atlas");
  if (!r.ok) back({ error: r.errors.join(" | ") });
  else back({ saved: String(r.version) });
}

export async function rollbackPolicyAction(f: FormData) {
  const { user } = await requireCommandCenter();
  const r = await rollbackPolicy(Number(f.get("version")), { id: user.id, name: user.name });
  revalidatePath("/command-center/atlas");
  if (!r.ok) back({ error: r.errors.join(" | ") });
  else back({ saved: String(r.version) });
}

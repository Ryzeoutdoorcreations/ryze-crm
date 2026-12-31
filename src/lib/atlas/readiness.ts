/**
 * ATLAS handoff + readiness checks in SHADOW mode (ATLAS package §4, Phase 1). Pure: the records come in from
 * ./board.ts. The result is shown on the ATLAS page and fed to the ATLAS report; it never blocks a job or moves a stage.
 *
 * Rules (package §4):
 * - Score = met applicable requirements ÷ applicable requirements × 100, equal weights. "Unknown" counts as not met.
 *   No applicable requirement → score unknown, never 100%.
 * - Any critical requirement not met (or unknown) → not ready, whatever the score.
 * - A won stage alone is never taken as a signature: the contract record must say signed.
 * - Rules RyzeOS can't check yet (811 applicability, HOA need, Ryze installation standards) are listed as
 *   "rule pending" and left out of the score, so the score is honest about what it covers.
 */
import { DEFAULT_POLICY, readinessBand, type AtlasPolicy, type ReadinessBand } from "./policy";

export type Severity = "critical" | "high" | "moderate" | "low";
export type ReqStatus = "met" | "unmet" | "unknown" | "na";
export type ReqGroup = "handoff" | "install";
export type Requirement = { key: string; group: ReqGroup; label: string; severity: Severity; status: ReqStatus; evidence: string; owner: string; link?: string };

export type ReadinessJob = {
  id: string; number: number; customer: string; stageKey: string; stageName: string; projectManager: string | null; salesRep: string | null;
  /** The signed-contract record for the job's quote, if any. readiness = the shared rule in src/lib/contracts.ts. */
  contract: { id: string; number: number; status: string; paymentMethod: string | null; depositOk: boolean; financingOk: boolean } | null;
  quote: { status: string; workDescription: string | null } | null;
  hasAddress: boolean;
  sitePhotos: number;
  /** Profit per job (Reports math): costs known = price > 0 and some cost entered. */
  costsKnown: boolean | null;
  nextVisit: { id: string; startAt: Date; crewIds: string[] } | null;
  pos: { number: number; status: string; deliveryNote: string | null }[];
  permits: { kind: string; name: string; status: string }[];
  changeOrders: { number: number; status: string }[];
};

export type ReadinessResult = {
  jobId: string; requirements: Requirement[];
  handoffScore: number | null; score: number | null; band: ReadinessBand; criticalBlocked: boolean;
  blockers: Requirement[]; installWithinHours: number | null;
};

/** Rules the package asks for that RyzeOS can't check until someone approves them (blockers B7, B8). */
export const RULES_PENDING = [
  "Arizona 811 (Blue Stake) need per job: a ticket is checked when one is on the job's Permits, but when one is required isn't defined yet.",
  "HOA approval need per job: checked only when an HOA permit is on the job.",
  "Ryze installation standards per service (turf, pavers, pergolas, kitchens): not written down yet, so no quality rule is applied.",
  "Weather, equipment and customer-readiness checks: no verified source yet.",
];

const SIGNED_QUOTE = ["approved", "converted"];
const AWAITING_CO = ["sent", "viewed"];
const RECEIVED = ["received", "will_call"];

export function evaluateJob(j: ReadinessJob, now: Date, policy: AtlasPolicy = DEFAULT_POLICY): ReadinessResult {
  const r: Requirement[] = [];
  const job = `/jobs/${j.id}`;
  const rep = j.salesRep ? `Sales rep (${j.salesRep})` : "Sales rep";
  const pm = j.projectManager ? `PM (${j.projectManager})` : "Production Manager";
  const c = j.contract;

  // ── Handoff (package §4: contract, deposit, financing, scope, site, budget, instructions) ──
  r.push({ key: "contract_signed", group: "handoff", label: "Signed contract", severity: "critical", owner: rep, link: job,
    status: !c ? "unknown" : c.status === "signed" ? "met" : "unmet",
    evidence: !c ? "No contract record found for this job's quote." : `Contract #${c.number} is ${c.status}.` });
  r.push({ key: "deposit", group: "handoff", label: "Deposit paid or waiver approved", severity: "critical", owner: rep, link: job,
    status: !c || c.status !== "signed" ? "unknown" : c.depositOk ? "met" : "unmet",
    evidence: !c || c.status !== "signed" ? "Can't check without a signed contract." : c.depositOk ? "Deposit covered (paid, $0, or waiver approved)." : "Deposit not paid and no approved waiver." });
  const financed = c?.paymentMethod === "financing";
  r.push({ key: "financing", group: "handoff", label: "Financing approved", severity: "critical", owner: rep, link: job,
    status: !c ? "unknown" : !financed ? "na" : c.financingOk ? "met" : "unmet",
    evidence: !c ? "No contract record." : !financed ? "Not a financed job." : c.financingOk ? "Financing approved (approval is not funding)." : "Financing not approved yet." });
  r.push({ key: "accepted_scope", group: "handoff", label: "Accepted quote / option", severity: "high", owner: rep, link: job,
    status: !j.quote ? "unknown" : SIGNED_QUOTE.includes(j.quote.status) || c?.status === "signed" ? "met" : "unmet",
    evidence: !j.quote ? "Job has no quote linked." : `Quote is ${j.quote.status}.` });
  r.push({ key: "address", group: "handoff", label: "Job address", severity: "high", owner: "Office", link: job,
    status: j.hasAddress ? "met" : "unmet", evidence: j.hasAddress ? "Address on file." : "No job or customer address." });
  r.push({ key: "pm_assigned", group: "handoff", label: "Project manager assigned", severity: "moderate", owner: "Production Manager", link: job,
    status: j.projectManager ? "met" : "unmet", evidence: j.projectManager ? `PM: ${j.projectManager}.` : "No project manager." });
  r.push({ key: "job_costs", group: "handoff", label: "Job budget (costs entered)", severity: "moderate", owner: pm, link: job,
    status: j.costsKnown == null ? "unknown" : j.costsKnown ? "met" : "unmet",
    evidence: j.costsKnown == null ? "No signed contract, so profit per job can't be worked out." : j.costsKnown ? "Contract price and costs are on file." : "No materials, vendor bill or crew pay on file yet, so margin is unknown." });
  r.push({ key: "site_photos", group: "handoff", label: "Site / before photos", severity: "moderate", owner: rep, link: job,
    status: j.sitePhotos > 0 ? "met" : "unmet", evidence: j.sitePhotos > 0 ? `${j.sitePhotos} site or before photo(s).` : "No site survey or before photos." });
  r.push({ key: "work_description", group: "handoff", label: "Description of work / crew instructions", severity: "low", owner: rep, link: job,
    status: j.quote?.workDescription?.trim() ? "met" : "unmet", evidence: j.quote?.workDescription?.trim() ? "Description of work is filled in." : "Description of work is empty." });

  // ── Install readiness (only when an install visit is booked) ──
  const v = j.nextVisit;
  const installWithinHours = v ? Math.round((v.startAt.getTime() - now.getTime()) / 3_600_000) : null;
  if (v) {
    r.push({ key: "crew_assigned", group: "install", label: "Crew assigned to the install", severity: "critical", owner: pm, link: job,
      status: v.crewIds.length ? "met" : "unmet", evidence: v.crewIds.length ? `${v.crewIds.length} crew on the visit.` : "Install visit has no crew." });
    const live = j.pos.filter((p) => p.status !== "cancelled");
    const issue = live.filter((p) => p.status === "issue");
    const notIn = live.filter((p) => !RECEIVED.includes(p.status) && p.status !== "issue");
    r.push({ key: "materials", group: "install", label: "Materials received", severity: "high", owner: pm, link: job,
      status: !live.length ? "unknown" : issue.length || notIn.length ? "unmet" : "met",
      evidence: !live.length ? "No purchase order on file, so delivery can't be verified."
        : issue.length ? `PO #${issue[0].number} delivered short or damaged${issue[0].deliveryNote ? `: ${issue[0].deliveryNote.slice(0, 80)}` : ""}.`
        : notIn.length ? `${notIn.length} PO(s) not received yet (${notIn.map((p) => `#${p.number} ${p.status}`).join(", ")}).` : "All POs received." });
    if (j.permits.length) {
      const open = j.permits.filter((p) => p.status !== "approved");
      r.push({ key: "permits", group: "install", label: "Permits / HOA / 811 on file approved", severity: "critical", owner: pm, link: job,
        status: open.length ? "unmet" : "met", evidence: open.length ? open.map((p) => `${p.name} ${p.status}`).join("; ") : "Every permit on the job is approved." });
    } else r.push({ key: "permits", group: "install", label: "Permits / HOA / 811", severity: "critical", owner: pm, link: job, status: "na",
      evidence: "None recorded on the job. Whether one is needed isn't checked yet (rule pending)." });
    const waiting = j.changeOrders.filter((x) => AWAITING_CO.includes(x.status));
    r.push({ key: "change_orders", group: "install", label: "Change orders signed before the work", severity: "moderate", owner: pm, link: job,
      status: !j.changeOrders.length ? "na" : waiting.length ? "unmet" : "met",
      evidence: !j.changeOrders.length ? "No change orders." : waiting.length ? `Change order ${waiting.map((x) => `#${x.number}`).join(", ")} waiting on the customer.` : "No change order waiting on the customer." });
  }

  const score = (list: Requirement[]) => { const app = list.filter((x) => x.status !== "na"); return app.length ? Math.round((app.filter((x) => x.status === "met").length / app.length) * 1000) / 10 : null; };
  const blockers = r.filter((x) => x.status === "unmet" || x.status === "unknown")
    .sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
  const criticalBlocked = blockers.some((x) => x.severity === "critical");
  const all = score(r);
  return { jobId: j.id, requirements: r, handoffScore: score(r.filter((x) => x.group === "handoff")), score: all,
    band: readinessBand(all, criticalBlocked, policy.readiness), criticalBlocked, blockers, installWithinHours };
}

export const SEV_ORDER: Record<Severity, number> = { critical: 0, high: 1, moderate: 2, low: 3 };

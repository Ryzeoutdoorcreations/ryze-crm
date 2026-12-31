/**
 * What the customer portal shows. Only customer-safe fields are read here: never costs, internal notes, commissions,
 * loan plans or who on the team did what. Documents link to the same customer pages the customer already gets
 * (/q proposal, /c agreement, /i invoice), so prices are shown exactly as they are there.
 */
import "server-only";
import { db } from "./db";
import { READY } from "./photos";
import { CLIENT_PHOTOS } from "./warranty-photos";
import { portalDesigns } from "./portal-designs";
import { invoiceToken, loadInvoice } from "./invoice-view";
import { jobCoverage, warrantyConfig, warrantyStart, serviceState } from "./warranty";

export const TZ = "America/Phoenix";

/** The customer's view of the production board, in plain words. */
export const PORTAL_STEPS = ["Agreement signed", "Welcome call", "Getting ready", "Install", "Final walkthrough", "Complete"] as const;
const STAGE_STEP: Record<string, { step: number; say: string }> = {
  newly_sold: { step: 1, say: "Your project is booked! Our project team will call to introduce themselves and go over next steps." },
  to_order: { step: 1, say: "Your project is booked! Some of your items are made to order, so we're placing that order now. Our project team will call to go over next steps." },
  intro_call: { step: 2, say: "Thanks for the welcome call. Next we get everything ready for your install." },
  pre_production: { step: 2, say: "We're getting your project ready: design details, any HOA or city approvals, and materials." },
  materials_pending: { step: 2, say: "We're ordering your materials. They usually arrive the day before your install." },
  materials_ordered: { step: 2, say: "Your materials are ordered. They usually arrive the day before your install." },
  in_progress: { step: 3, say: "Our crew is building your project." },
  on_hold: { step: 2, say: "Your project is paused for now. Your project manager will be in touch." },
  payment_pending: { step: 4, say: "Your project is built! We're wrapping up the final walkthrough and payment." },
  closed_out: { step: 5, say: "Your project is complete. Enjoy your new outdoor space!" },
};
export const stageForCustomer = (key: string | null | undefined) => STAGE_STEP[key ?? ""] ?? { step: 1, say: "Your project is booked. We'll keep you posted here." };

const APPT_NAMES: Record<string, string> = { sales: "Design appointment", measure: "Measure visit", install: "Install", service: "Service visit" };
export const QUOTE_SHOWN = ["sent", "viewed", "changes_requested", "approved", "converted"];
export const QUOTE_STATUS: Record<string, string> = { sent: "Ready for you", viewed: "Ready for you", changes_requested: "Changes requested", approved: "Approved", converted: "Approved" };
export const CONTRACT_STATUS: Record<string, string> = { sent: "Ready to sign", viewed: "Ready to sign", signed: "Signed" };

/** Photos the customer can see: the rep's site survey photos (not punch list ones) plus any photo the team shared. */
export const PORTAL_PHOTOS = { AND: [{ OR: [{ shared: true }, { phase: "site_survey", punchItemId: null }] }] };

export type Upcoming = { at: Date; allDay: boolean; title: string; detail: string | null };

export async function loadPortal(customerId: string) {
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { id: true, displayName: true, firstName: true, email: true, phone: true,
    properties: { orderBy: { isBilling: "desc" }, take: 1, select: { street1: true, city: true } } } });
  const now = new Date();
  const [jobs, quotes, contracts, invoiceRows, appts, serviceCalls, photos, texts] = await Promise.all([
    db.job.findMany({ where: { customerId, serviceCall: null }, orderBy: { createdAt: "desc" }, select: { id: true, number: true, title: true, completedAt: true, stageEnteredAt: true, startAt: true,
      stage: { select: { key: true, isWon: true, isLost: true } }, projectManager: { select: { name: true } },
      quote: { select: { contract: { select: { installAt: true } } } },
      visits: { where: { startAt: { gte: new Date(now.getTime() - 12 * 3600_000) }, completedAt: null }, orderBy: { startAt: "asc" }, select: { startAt: true, endAt: true, allDay: true, title: true } } } }),
    db.quote.findMany({ where: { customerId, publicToken: { not: null }, status: { in: QUOTE_SHOWN } }, orderBy: { createdAt: "desc" },
      select: { id: true, number: true, title: true, status: true, total: true, sentAt: true, approvedAt: true, publicToken: true } }),
    db.contract.findMany({ where: { customerId, publicToken: { not: null }, status: { in: ["sent", "viewed", "signed"] } }, orderBy: { createdAt: "desc" },
      select: { id: true, number: true, title: true, status: true, total: true, signedAt: true, publicToken: true, installAt: true } }),
    db.invoice.findMany({ where: { customerId, status: { notIn: ["draft", "void"] }, jobberId: null }, orderBy: { createdAt: "desc" }, select: { id: true } }),
    db.appointment.findMany({ where: { customerId, startAt: { gte: now }, status: { in: ["scheduled", "confirmed"] } }, orderBy: { startAt: "asc" },
      select: { type: true, startAt: true, assignedTo: { select: { name: true } } } }),
    db.serviceCall.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, select: { id: true, number: true, issue: true, status: true, createdAt: true,
      job: { select: { visits: { select: { startAt: true, completedAt: true, allDay: true } },
        photos: { where: CLIENT_PHOTOS, orderBy: { createdAt: "asc" }, select: { id: true, markedUp: true } } } } } }),
    // David (2026-12-16): the sales rep's install photos (Site survey tag, e.g. the yard photos taken at Pick install date) show
    // automatically. Every other photo (crew before/during/after, Issue) still shows only when the team shares it.
    db.jobPhoto.findMany({ where: { customerId, ...PORTAL_PHOTOS, ...READY }, orderBy: [{ takenAt: "asc" }, { createdAt: "asc" }],
      select: { id: true, phase: true, caption: true, kind: true, markedUp: true, requirement: { select: { name: true } } } }),
    db.textMessage.findMany({ where: { customerId }, orderBy: { sentAt: "desc" }, take: 60, select: { id: true, direction: true, body: true, mediaUrls: true, sentAt: true, status: true } }),
  ]);

  // Invoices: what the customer themselves still owes. A financed share is paid by the lender after the job, so it isn't "due" from them.
  const invoices = [];
  for (const { id } of invoiceRows) {
    const inv = await loadInvoice({ id });
    if (!inv) continue;
    const lender = inv.financed ? inv.rows.find((r) => /financing/i.test(r.label)) : null;
    const owed = Math.max(Number(inv.balance) - (lender && !lender.done ? lender.amount : 0), 0);
    const dueNow = inv.rows.find((r) => !r.done && !/financing/i.test(r.label));
    invoices.push({ id: inv.id, number: inv.number, title: inv.subject ?? inv.contract?.title ?? inv.job?.title ?? null, total: Number(inv.total), paid: Number(inv.paid),
      owed, dueNote: dueNow?.note ?? (owed > 0 ? "Balance due" : "Paid"), financedBy: lender && !lender.done ? lender.label.replace(/ financing$/, "") : null,
      status: inv.status, issuedAt: inv.issuedAt ?? inv.createdAt, token: await invoiceToken(inv.id) });
  }

  const active = jobs.filter((j) => j.stage && !j.stage.isWon && !j.stage.isLost);
  const finished = jobs.filter((j) => j.stage?.isWon || j.completedAt);
  const upcoming: Upcoming[] = [
    ...appts.map((a) => ({ at: a.startAt, allDay: false, title: APPT_NAMES[a.type] ?? "Appointment", detail: a.assignedTo ? `With ${a.assignedTo.name.split(" ")[0]}` : null })),
    ...jobs.filter((j) => !j.stage?.isLost).flatMap((j) => j.visits.filter((v) => v.startAt).map((v) => ({ at: v.startAt!, allDay: v.allDay,
      title: /install/i.test(v.title ?? "") || !v.title ? "Install day" : "Crew visit", detail: j.title }))),
    ...serviceCalls.filter((s) => s.status === "open").flatMap((s) => s.job.visits.filter((v) => v.startAt && !v.completedAt && v.startAt >= now)
      .map((v) => ({ at: v.startAt!, allDay: v.allDay, title: "Service visit", detail: `Service request #${s.number}` }))),
  ].sort((a, b) => +a.at - +b.at);
  // An install day picked at signing that isn't on the calendar as a visit yet.
  for (const j of active) {
    const day = j.quote?.contract?.installAt;
    if (day && day >= new Date(now.getTime() - 86_400_000) && !j.visits.length) upcoming.push({ at: day, allDay: true, title: "Install day", detail: j.title });
  }
  upcoming.sort((a, b) => +a.at - +b.at);

  // My Design tab (David, 2026-12-16): the design in 2D and 3D with measurements (src/lib/portal-designs.ts).
  const designs = await portalDesigns(customerId, quotes).catch((e) => { console.error("portal designs", e); return []; });

  // Warranty: each finished project's coverage, by category.
  const cfg = await warrantyConfig();
  const warranty = [];
  for (const j of finished) {
    if (!warrantyStart(j)) continue;
    const cov = await jobCoverage(j.id, cfg);
    warranty.push({ jobId: j.id, number: j.number, title: j.title ?? `Project #${j.number}`, start: cov.start, rows: cov.rows });
  }

  return {
    customer: c, first: c.firstName?.trim() || c.displayName.split(/[\s/&]+/)[0],
    active: active.map((j) => ({ id: j.id, number: j.number, title: j.title ?? `Project #${j.number}`, ...stageForCustomer(j.stage?.key), onHold: j.stage?.key === "on_hold",
      pm: j.projectManager?.name ?? null, next: j.visits.find((v) => v.startAt)?.startAt ?? j.quote?.contract?.installAt ?? null })),
    finished: finished.map((j) => ({ id: j.id, number: j.number, title: j.title ?? `Project #${j.number}`, completedAt: warrantyStart(j) })),
    quotes, contracts, invoices, upcoming,
    serviceCalls: serviceCalls.map((s) => ({ id: s.id, number: s.number, issue: s.issue, createdAt: s.createdAt, state: serviceState(s), open: s.status === "open", photos: s.job.photos })),
    photos, designs, texts: texts.reverse(), warranty, warrantyCfg: { exclusions: cfg.exclusions, fee: cfg.assessmentFee },
    owed: invoices.reduce((s, i) => s + i.owed, 0),
  };
}
export type PortalData = Awaited<ReturnType<typeof loadPortal>>;

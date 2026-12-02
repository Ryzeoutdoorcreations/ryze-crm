import { db } from "@/lib/db";
import { moveProject } from "@/lib/sales-flow";
import { audit } from "@/lib/audit";
import { PO_IN_HAND, PO_ORDERED } from "@/lib/purchasing";
import { can } from "@/lib/permissions";
import type { getSession } from "@/lib/auth";
import { jobPhotos, missingAfterPhotos } from "@/lib/photos";

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

export const AUTO_RULES: Record<string, string> = {
  crew_assigned: "Done by itself once a visit has crew on it",
  pos_sent: "Done by itself once every purchase order is sent",
  pos_received: "Done by itself once every purchase order is delivered or ready for will call",
};
export const STEP_KINDS: Record<string, string> = { check: "A tick", checkins: "Daily crew check-ins", photos: "Needs the required After photos" };
export const PHASES = { before: "Before", during: "During", after: "After" } as const;
export type Phase = keyof typeof PHASES;

/** David's checklist, 2026-11-29. Seeded once; edited in Settings > Project checklist. */
const DEFAULT_STEPS: { name: string; who: string; kind?: string; auto?: string; movesToStageKey?: string; help?: string }[] = [
  { name: "Welcome call", who: "pm", movesToStageKey: "intro_call", help: "Call the customer, introduce yourself and go over next steps." },
  { name: "Materials confirmed", who: "pm", movesToStageKey: "materials_pending", help: "Ticking this drafts the purchase orders." },
  { name: "Materials ordered", who: "pm", auto: "pos_sent", movesToStageKey: "materials_ordered" },
  { name: "Materials delivered / ready for will call", who: "pm", auto: "pos_received" },
  { name: "Crew is assigned", who: "pm", auto: "crew_assigned" },
  // David (2026-11-30): no daily check-ins; the rep's site survey photos are the Before photos. The job moves to In Progress on its first install day.
  { name: "Completed photos and walkthrough with customer", who: "crew", kind: "photos", movesToStageKey: "payment_pending", help: "Crew leader adds After photos, walks the job with the customer, then ticks this." },
  { name: "Final payment collected", who: "pm", movesToStageKey: "closed_out" },
];

export async function ensureChecklistSteps() {
  if (await db.setting.findUnique({ where: { key: "projects.checklistSeeded" } })) return dropCheckInsStep();
  // Pages load several things at once; the lock makes sure only one of them adds the defaults.
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('projects.checklistSeeded'))`;
    if (await tx.setting.findUnique({ where: { key: "projects.checklistSeeded" } })) return;
    if (!(await tx.checklistStep.count())) await tx.checklistStep.createMany({ data: DEFAULT_STEPS.map((s, i) => ({ ...s, order: i })) });
    await tx.setting.create({ data: { key: "projects.checklistSeeded", value: true } });
  });
  await dropCheckInsStep();
}

/** David (2026-11-30): turns off the daily check-ins step on checklists seeded before then (once; it can be turned back on in Settings). */
let dropped = false;
async function dropCheckInsStep() {
  if (dropped) return;
  const KEY = "projects.checkInsStepDropped";
  if (!(await db.setting.findUnique({ where: { key: KEY } }))) {
    await db.checklistStep.updateMany({ where: { kind: "checkins" }, data: { active: false } });
    await db.setting.upsert({ where: { key: KEY }, update: {}, create: { key: KEY, value: true } }).catch(() => {});
  }
  dropped = true;
}

export const activeSteps = async () => {
  await ensureChecklistSteps();
  return db.checklistStep.findMany({ where: { active: true }, orderBy: { order: "asc" } });
};

type Facts = { crew: boolean; pos: { status: string }[]; checkIns: number; afterPhotos: number };
function autoDone(rule: string | null, f: Facts) {
  const live = f.pos.filter((p) => p.status !== "cancelled");
  if (rule === "crew_assigned") return f.crew;
  if (rule === "pos_sent") return live.length > 0 && live.every((p) => PO_ORDERED.includes(p.status));
  if (rule === "pos_received") return live.length > 0 && live.every((p) => PO_IN_HAND.includes(p.status));
  return false;
}

/** Facts for many jobs at once (board, Projects home): a handful of queries, not one per job. */
async function factsFor(jobIds: string[]) {
  const [crewed, pos, checkIns, after] = await Promise.all([
    db.visit.findMany({ where: { jobId: { in: jobIds }, assignments: { some: {} } }, select: { jobId: true }, distinct: ["jobId"] }),
    db.purchaseOrder.findMany({ where: { jobId: { in: jobIds } }, select: { jobId: true, status: true } }),
    db.jobCheckIn.groupBy({ by: ["jobId"], where: { jobId: { in: jobIds } }, _count: true, _max: { createdAt: true } }),
    db.jobPhoto.groupBy({ by: ["jobId"], where: { jobId: { in: jobIds }, phase: "after" }, _count: true }),
  ]);
  const crewSet = new Set(crewed.map((v) => v.jobId));
  const m = new Map<string, Facts & { lastCheckIn: Date | null }>();
  for (const id of jobIds) {
    const c = checkIns.find((x) => x.jobId === id);
    m.set(id, { crew: crewSet.has(id), pos: pos.filter((p) => p.jobId === id), checkIns: c?._count ?? 0, lastCheckIn: c?._max.createdAt ?? null,
      afterPhotos: after.find((x) => x.jobId === id)?._count ?? 0 });
  }
  return m;
}

export type StepState = { id: string; name: string; who: string; kind: string; auto: string | null; help: string | null; movesToStageKey: string | null;
  done: boolean; automatic: boolean; byStage: boolean; doneAt: Date | null; doneBy: string | null };

/** Every job's checklist, with done / not done. */
export async function checklistsFor(jobIds: string[]) {
  const out = new Map<string, { steps: StepState[]; done: number; total: number; next: StepState | null; checkIns: number; lastCheckIn: Date | null; afterPhotos: number }>();
  if (!jobIds.length) return out;
  const [steps, items, facts, jobs, stages] = await Promise.all([
    activeSteps(),
    db.jobChecklistItem.findMany({ where: { jobId: { in: jobIds } }, include: { doneBy: { select: { name: true } } } }),
    factsFor(jobIds),
    db.job.findMany({ where: { id: { in: jobIds } }, select: { id: true, stage: { select: { key: true, order: true } } } }),
    db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, select: { key: true, order: true } }),
  ]);
  const stageOrder = new Map(stages.map((x) => [x.key, x.order]));
  for (const jobId of jobIds) {
    const f = facts.get(jobId)!;
    // A job already at or past a step's stage (e.g. moved on the board, or imported from Jobber) counts that step as done.
    const cur = jobs.find((j) => j.id === jobId)?.stage;
    const past = (key: string | null) => !!key && !!cur && !PAUSED.includes(cur.key) && stageOrder.has(key) && cur.order >= stageOrder.get(key)!;
    // Everything up to the last step whose stage the job has reached is behind it.
    const pastUpTo = steps.reduce((m, s, i) => (past(s.movesToStageKey) ? i : m), -1);
    const list = steps.map((s, idx): StepState => {
      const it = items.find((i) => i.jobId === jobId && i.stepId === s.id);
      const automatic = !it && (autoDone(s.auto, f) || idx <= pastUpTo);
      return { id: s.id, name: s.name, who: s.who, kind: s.kind, auto: s.auto, help: s.help, movesToStageKey: s.movesToStageKey,
        done: !!it || automatic, automatic, byStage: automatic && idx <= pastUpTo && !autoDone(s.auto, f), doneAt: it?.doneAt ?? null, doneBy: it?.doneBy?.name ?? null };
    });
    const done = list.filter((s) => s.done).length;
    out.set(jobId, { steps: list, done, total: list.length, next: list.find((s) => !s.done) ?? null, checkIns: f.checkIns, lastCheckIn: f.lastCheckIn, afterPhotos: f.afterPhotos });
  }
  return out;
}

const PAUSED = ["on_hold", "repairs", "cancelled"];

/** Hourly: a job whose first crew visit has started moves to In Progress (this used to happen on the first daily check-in). */
export async function startInstallDays() {
  const target = await db.pipelineStage.findFirst({ where: { pipeline: "PRODUCTION", key: "in_progress" } });
  if (!target) return 0;
  const jobs = await db.job.findMany({ where: { stage: { pipeline: "PRODUCTION", order: { lt: target.order }, key: { notIn: [...PAUSED, "closed_out"] } },
    // Visits copied from Jobber are history: they never move a job (Jobber migration).
    serviceCall: null, visits: { some: { startAt: { lte: new Date() }, jobberId: null, assignments: { some: {} } } } }, select: { id: true }, take: 200 });
  let moved = 0;
  for (const j of jobs) if (await advanceTo(j.id, "in_progress", null, "Install day started").catch(() => null)) moved++;
  return moved;
}

/** Move a job forward to a stage (never backward, and never out of On Hold, Cancelled or Closed Out). */
export async function advanceTo(jobId: string, stageKey: string | null, userId: string | null, why: string) {
  if (!stageKey) return null;
  const [job, target] = await Promise.all([
    db.job.findUniqueOrThrow({ where: { id: jobId }, select: { stage: true } }),
    db.pipelineStage.findFirst({ where: { pipeline: "PRODUCTION", key: stageKey } }),
  ]);
  if (!target || (job.stage && (job.stage.order >= target.order || [...PAUSED, "closed_out"].includes(job.stage.key)))) return null;
  // To Order holds the job until the PM taps "Items ordered" on the job page; only the install day starting moves it on.
  if (job.stage?.key === "to_order" && stageKey !== "in_progress") return null;
  await moveProject(jobId, target.id, { userId, reason: why });
  return target.name;
}

/** Field crew on a visit for this job (any date). */
export async function crewOnJob(s: Session, jobId: string) {
  if (!s.user.crewMember) return false;
  return !!(await db.visit.findFirst({ where: { jobId, assignments: { some: { crewMemberId: s.user.crewMember.id } } }, select: { id: true } }));
}

/** Office / PM with production edit, or the job's own crew. */
export async function jobAccess(s: Session, jobId: string): Promise<"office" | "crew" | null> {
  if (can(s.perms, "production", "edit")) return "office";
  if (can(s.perms, "projects") && (await crewOnJob(s, jobId))) return "crew";
  return null;
}

/** Tick or untick a step. Ticking can move the job forward. Returns the stage it moved to, if any. */
export async function setStep(s: Session, jobId: string, stepId: string, done: boolean) {
  const who = await jobAccess(s, jobId);
  const step = await db.checklistStep.findUnique({ where: { id: stepId } });
  if (!who || !step) throw new Error("You can't change this step.");
  if (who === "crew" && step.who !== "crew") throw new Error("The office ticks this step.");
  if (!done) {
    await db.jobChecklistItem.deleteMany({ where: { jobId, stepId } });
    await audit(s.user.id, "job", jobId, "checklist_untick", { step: step.name });
    return null;
  }
  if (step.kind === "photos") {
    const missing = await missingAfterPhotos(jobId);
    if (missing.length) throw new Error(`Add the After photos first: ${missing.join(", ")}.`);
  }
  await db.jobChecklistItem.upsert({ where: { jobId_stepId: { jobId, stepId } }, update: {}, create: { jobId, stepId, doneById: s.user.id } });
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: { customerId: true } });
  await db.activity.create({ data: { type: "job_note", jobId, customerId: job.customerId, userId: s.user.id, body: `✓ ${step.name}` } });
  await audit(s.user.id, "job", jobId, "checklist_tick", { step: step.name });
  return advanceTo(jobId, step.movesToStageKey, s.user.id, step.name);
}

/** A crew check-in. The first one moves the job along (Daily check-ins step). */
export async function addCheckIn(s: Session, jobId: string, note: string) {
  if (!(await jobAccess(s, jobId))) throw new Error("You're not on this job.");
  const first = !(await db.jobCheckIn.count({ where: { jobId } }));
  const c = await db.jobCheckIn.create({ data: { jobId, userId: s.user.id, note } });
  await audit(s.user.id, "job", jobId, "check_in", { id: c.id });
  if (first) {
    const step = (await activeSteps()).find((x) => x.kind === "checkins");
    if (step?.active) await advanceTo(jobId, step.movesToStageKey, s.user.id, "First crew check-in").catch((e) => console.error("check-in move", e));
  }
  return c.id;
}

const TZ = "America/Phoenix";
export const shortWhen = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Everything the job page and My jobs need for the checklist, photos and check-ins. */
export async function projectPanel(s: Session, jobId: string) {
  const [lists, photos, checkIns, punch, signOffs, board, job] = await Promise.all([
    checklistsFor([jobId]),
    db.jobPhoto.findMany({ where: { jobId, punchItemId: null }, orderBy: { createdAt: "desc" }, select: { id: true, phase: true, caption: true, createdAt: true, checkInId: true, takenById: true, takenBy: { select: { name: true } } } }),
    db.jobCheckIn.findMany({ where: { jobId }, orderBy: { createdAt: "desc" }, take: 60, include: { user: { select: { name: true } } } }),
    db.punchItem.findMany({ where: { jobId }, orderBy: { createdAt: "asc" }, include: { createdBy: { select: { name: true } }, doneBy: { select: { name: true } }, photos: { select: { id: true } } } }),
    db.jobSignOff.findMany({ where: { jobId }, orderBy: { signedAt: "desc" }, select: { id: true, signerName: true, signedAt: true, note: true, takenBy: { select: { name: true } } } }),
    jobPhotos(s, jobId),
    db.job.findUniqueOrThrow({ where: { id: jobId }, select: { customerId: true } }),
  ]);
  const c = lists.get(jobId)!;
  return {
    checklist: {
      steps: c.steps.map((st) => ({ id: st.id, name: st.name, who: st.who, kind: st.kind, help: st.help, done: st.done, automatic: st.automatic,
        autoNote: st.auto ? AUTO_RULES[st.auto] ?? null : null,
        doneLine: st.byStage ? "The job is already past this step" : st.automatic ? "Done automatically" : st.doneAt ? `${st.doneBy ?? "Someone"} · ${shortWhen(st.doneAt)}` : null })),
      checkIns: c.checkIns, lastCheckIn: c.lastCheckIn ? shortWhen(c.lastCheckIn) : null, afterPhotos: c.afterPhotos, done: c.done, total: c.total,
    },
    photos: photos.map((p) => ({ id: p.id, phase: p.phase, caption: p.caption, when: shortWhen(p.createdAt), by: p.takenBy?.name ?? null, mine: p.takenById === s.user.id, checkInId: p.checkInId })),
    checkIns: checkIns.map((ci) => ({ id: ci.id, note: ci.note, when: shortWhen(ci.createdAt), by: ci.user.name })),
    punch: punch.map((p) => ({ id: p.id, text: p.text, by: p.createdBy.name, when: shortWhen(p.createdAt), done: !!p.doneAt,
      doneLine: p.doneAt ? `${p.doneBy?.name ?? "Someone"} · ${shortWhen(p.doneAt)}` : null, photoIds: p.photos.map((x) => x.id) })),
    signOffs: signOffs.map((x) => ({ id: x.id, name: x.signerName, when: shortWhen(x.signedAt), note: x.note, by: x.takenBy.name })),
    /** For the photo board (PhotoBoard): tags, required photos, GPS, videos */
    board: { ...board, customerId: job.customerId },
  };
}

// ───────────── Punch list and customer sign-off ─────────────

export async function addPunchItem(s: Session, jobId: string, text: string) {
  if (!(await jobAccess(s, jobId))) throw new Error("You're not on this job.");
  const p = await db.punchItem.create({ data: { jobId, text: text.slice(0, 500), createdById: s.user.id } });
  await audit(s.user.id, "job", jobId, "punch_add", { id: p.id, text });
  return p.id;
}

export async function setPunchItem(s: Session, id: string, done: boolean | "delete") {
  const p = await db.punchItem.findUnique({ where: { id }, select: { jobId: true, createdById: true, text: true } });
  if (!p) return null;
  const who = await jobAccess(s, p.jobId);
  if (!who) throw new Error("You're not on this job.");
  if (done === "delete") {
    if (who !== "office" && p.createdById !== s.user.id) throw new Error("Only the office can delete this item.");
    await db.punchItem.delete({ where: { id } });
  } else {
    await db.punchItem.update({ where: { id }, data: done ? { doneAt: new Date(), doneById: s.user.id } : { doneAt: null, doneById: null } });
  }
  await audit(s.user.id, "job", p.jobId, done === "delete" ? "punch_delete" : done ? "punch_done" : "punch_reopen", { id, text: p.text });
  return p.jobId;
}

/** The customer signs off on the finished job. Every punch item must be done first. Also ticks the walkthrough step when it can. */
export async function signOffJob(s: Session, jobId: string, p: { name: string; note: string | null; png: Buffer }) {
  if (!(await jobAccess(s, jobId))) throw new Error("You're not on this job.");
  const open = await db.punchItem.count({ where: { jobId, doneAt: null } });
  if (open) throw new Error(`Finish the punch list first (${open} item${open === 1 ? "" : "s"} still open).`);
  const so = await db.jobSignOff.create({ data: { jobId, signerName: p.name, note: p.note, signature: p.png, takenById: s.user.id } });
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: { customerId: true } });
  await db.activity.create({ data: { type: "job_note", jobId, customerId: job.customerId, userId: s.user.id, body: `✍️ ${p.name} signed off on the finished job${p.note ? `: ${p.note}` : ""}` } });
  await audit(s.user.id, "job", jobId, "sign_off", { id: so.id, name: p.name });
  const walk = (await activeSteps()).find((x) => x.kind === "photos");
  let moved: string | null = null;
  if (walk && !(await db.jobChecklistItem.findUnique({ where: { jobId_stepId: { jobId, stepId: walk.id } } }))) {
    // The office can tick every step; the crew can tick crew steps. Missing After photos just leaves it unticked.
    moved = await setStep(s, jobId, walk.id, true).catch(() => null);
  }
  return moved;
}

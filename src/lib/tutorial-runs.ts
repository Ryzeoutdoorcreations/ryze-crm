/**
 * Training runs (see src/lib/tutorials.ts for the walkthroughs themselves): who has one assigned, where they are,
 * and the practice customers each one made. Practice customers are test customers (isTest), which every list,
 * report, automation and customer message already skips; they're removed when the run ends.
 */
import "server-only";
import { db } from "./db";
import { audit } from "./audit";
import { salesStage } from "./sales-flow";

/** People added after training shipped get it on their first sign-in. Everyone else can take it from More › Training. */
export const TRAINING_LAUNCH = new Date("2026-12-03T00:00:00-07:00");
/** Owners and Admins see everyone's training and can assign it again. */
export const canManageTraining = (roleKey: string) => roleKey === "owner" || roleKey === "general_manager";

const OPEN = ["assigned", "active"];

/** The run to show right now, if any. New teammates get one made on their first sign-in. */
export async function currentRun(user: { id: string; createdAt: Date }, tour: string) {
  const run = await db.tutorialRun.findFirst({ where: { userId: user.id, status: { in: OPEN } }, orderBy: { createdAt: "desc" } });
  if (run || user.createdAt < TRAINING_LAUNCH) return run;
  if (await db.tutorialRun.count({ where: { userId: user.id } })) return null;
  return db.tutorialRun.create({ data: { userId: user.id, tour } });
}

/** The active run when this person is in training, so their saves can be made as practice. */
export const activeRun = (userId: string) => db.tutorialRun.findFirst({ where: { userId, status: "active" }, orderBy: { createdAt: "desc" } });

export async function notePracticeCustomer(runId: string, customerId: string) {
  await db.tutorialRun.update({ where: { id: runId }, data: { practiceCustomerIds: { push: customerId } } });
}

const azDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });

/** Sales walkthrough: a practice customer with an appointment today for this rep, so Home has one to open. */
async function seedSalesPractice(runId: string, userId: string) {
  const day = azDay(new Date());
  // The next whole hour, kept inside today in Arizona so it shows under "Your appointments today".
  let start = new Date(Math.ceil((Date.now() + 15 * 60_000) / 3_600_000) * 3_600_000);
  if (azDay(start) !== day) start = new Date(Date.now() + 5 * 60_000);
  const customer = await db.customer.create({ data: { displayName: "Practice Customer", firstName: "Practice", lastName: "Customer", isTest: true, tags: ["training"],
    billingStreet1: "190 E Corporate Pl", billingCity: "Chandler", billingState: "AZ", billingZip: "85225", assignedToId: userId } });
  const stage = await salesStage("appt_scheduled");
  const opp = await db.opportunity.create({ data: { title: "Practice Customer project", customerId: customer.id, stageId: stage.id, ownerId: userId } });
  await db.appointment.create({ data: { type: "sales", startAt: start, endAt: new Date(start.getTime() + 90 * 60_000), customerId: customer.id, opportunityId: opp.id,
    assignedToId: userId, notes: "Practice appointment for training" } });
  await notePracticeCustomer(runId, customer.id);
  return customer.id;
}

/** Starts (or restarts) a walkthrough. Any earlier open run is closed and its practice customers removed. */
export async function startRun(userId: string, tour: string) {
  const open = await db.tutorialRun.findFirst({ where: { userId, status: { in: OPEN } }, orderBy: { createdAt: "desc" } });
  if (open?.practiceCustomerIds.length) await removePractice(open.practiceCustomerIds);
  const run = open
    ? await db.tutorialRun.update({ where: { id: open.id }, data: { tour, status: "active", step: 0, practiceCustomerIds: [], startedAt: new Date(), finishedAt: null } })
    : await db.tutorialRun.create({ data: { userId, tour, status: "active", startedAt: new Date() } });
  if (tour === "sales") await seedSalesPractice(run.id, userId);
  await audit(userId, "tutorial", run.id, "start", { tour });
  return db.tutorialRun.findUniqueOrThrow({ where: { id: run.id } });
}

export async function saveStep(userId: string, runId: string, step: number) {
  await db.tutorialRun.updateMany({ where: { id: runId, userId, status: "active" }, data: { step: Math.max(0, Math.floor(step)) } });
}

/** Done or skipped: the run closes and its practice customers go away. */
export async function endRun(userId: string, runId: string, status: "done" | "skipped") {
  const run = await db.tutorialRun.findFirst({ where: { id: runId, userId } });
  if (!run) return;
  await db.tutorialRun.update({ where: { id: run.id }, data: { status, finishedAt: new Date(), practiceCustomerIds: [] } });
  if (run.practiceCustomerIds.length) await removePractice(run.practiceCustomerIds);
  await audit(userId, "tutorial", run.id, status, { tour: run.tour, step: run.step });
}

/** Owner/Admin: show the walkthrough again on this person's next screen. */
export async function assignRun(userId: string, tour: string, byId: string) {
  const open = await db.tutorialRun.findFirst({ where: { userId, status: { in: OPEN } } });
  if (open) {
    if (open.practiceCustomerIds.length) await removePractice(open.practiceCustomerIds);
    await db.tutorialRun.update({ where: { id: open.id }, data: { tour, status: "assigned", step: 0, practiceCustomerIds: [], assignedById: byId, startedAt: null } });
  } else await db.tutorialRun.create({ data: { userId, tour, assignedById: byId } });
  await audit(byId, "tutorial", userId, "assign", { tour });
}

/**
 * Removes practice customers and everything made for them. Only ever touches test customers. If something else got
 * attached that blocks the delete, they stay as hidden test customers with their appointments cancelled.
 */
export async function removePractice(ids: string[]) {
  const mine = (await db.customer.findMany({ where: { id: { in: ids }, isTest: true }, select: { id: true } })).map((c) => c.id);
  if (!mine.length) return;
  const where = { customerId: { in: mine } };
  try {
    await db.$transaction([
      db.activity.deleteMany({ where }),
      db.appointment.deleteMany({ where }),
      db.task.deleteMany({ where }),
      db.quote.deleteMany({ where }),
      db.opportunity.deleteMany({ where }),
      db.property.deleteMany({ where }),
      db.customer.deleteMany({ where: { id: { in: mine } } }),
    ]);
  } catch (e) {
    console.error("training: practice cleanup fell back to cancelling", (e as Error).message);
    await db.appointment.updateMany({ where, data: { status: "cancelled" } }).catch(() => {});
  }
}

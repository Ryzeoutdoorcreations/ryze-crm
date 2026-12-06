/**
 * The practice run ("Train now", src/lib/tutorials.ts) carries on through the customer-facing proposal (/q) and
 * contract (/c) screens the rep presents on. Only shows for a signed-in teammate whose practice run is active; a
 * customer opening their own link never sees it.
 */
import { Suspense } from "react";
import { getSession } from "@/lib/auth";
import { activeRun } from "@/lib/tutorial-runs";
import { buildTour } from "@/lib/tutorials";
import { Coach } from "./coach";

export async function PracticeCoach() {
  const session = await getSession().catch(() => null);
  if (!session) return null;
  const run = await activeRun(session.user.id);
  if (!run || run.tour !== "practice") return null;
  const tour = buildTour("practice", { first: session.user.name.split(/\s+/)[0], items: [], tabs: [] });
  return <Suspense><Coach tour={tour} run={{ id: run.id, status: "active", step: run.step, tour: run.tour, customerId: run.practiceCustomerIds[0] ?? null }} /></Suspense>;
}

"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { connectionInfo, forgetTokens, jobberConfigured, loadSchema, nodeType, rootField, typeFields, type Spec } from "@/lib/jobber/api";
import { activeRun, cancelRun, pauseRun, requestSkip, resumeRun, startRollback, startRun, step, undoableRunId, type Cursor, type EntityStats, type Mode, type StepLog } from "@/lib/jobber/engine";
import { PHASES } from "@/lib/jobber/entities";
import { kickBackground, ownerSession } from "@/lib/jobber/access";
import { storageKind } from "@/lib/jobber/storage";

async function owner() {
  const s = await ownerSession();
  if (!s) redirect("/settings");
  return s;
}

const fail = (e: unknown) => ({ error: String((e as Error)?.message ?? e).slice(0, 300) });

export type RunView = {
  id: string; mode: string; status: string; startedAt: string; finishedAt: string | null; error: string | null;
  phase: number; phaseLabel: string; progress: number; since: string | null;
  rows: { key: string; label: string; s: EntityStats | null; state: "done" | "now" | "todo" }[];
  notes: string[]; reconciliation: Record<string, unknown> | null;
  wait: { why: string; at: string } | null; lastStepAt: string | null; skippable: boolean; log: StepLog[];
};

export type JobberView = {
  configured: boolean; connection: Awaited<ReturnType<typeof connectionInfo>>; storage: string;
  run: RunView | null; failures: { entity: string; jobberId: string; error: string | null }[];
  previews: { entity: string; action: string; jobberId: string; before: unknown }[];
  history: { id: string; mode: string; status: string; startedAt: string; finishedAt: string | null; created: number; updated: number; failed: number }[];
  undoId: string | null; canSync: boolean; backup: { entity: string; count: number }[];
  fields: { label: string; type: string | null; available: number; missing: string[] }[] | null;
};

function runView(r: NonNullable<Awaited<ReturnType<typeof db.jobberRun.findFirst>>>): RunView {
  const c = r.cursor as Cursor, stats = (r.stats ?? {}) as Record<string, EntityStats>;
  const cur = Math.min(c.phase ?? 0, PHASES.length);
  const curPhase = PHASES[cur];
  const within = curPhase && stats[curPhase.key]?.total ? Math.min(1, (stats[curPhase.key].fetched ?? 0) / stats[curPhase.key].total!) : 0;
  return {
    id: r.id, mode: r.mode, status: r.status, startedAt: r.startedAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null, error: r.error,
    phase: cur, phaseLabel: r.status === "rolled_back" ? "Undone: changes from this run were removed" : c.rollback ? "Undoing changes" : r.status === "cancelled" ? "Cancelled" : curPhase?.label ?? "Finished", since: r.since?.toISOString() ?? null,
    progress: r.status === "done" ? 1 : Math.min(0.99, (cur + within) / PHASES.length),
    rows: PHASES.filter((p) => p.kind !== "reconcile").map((p, i) => ({ key: p.key, label: p.label, s: stats[p.key] ?? null, state: i < cur || r.status === "done" ? "done" : i === cur ? "now" : "todo" })),
    notes: c.notes ?? [], wait: c.wait ?? null, log: c.log ?? [], skippable: !!curPhase && curPhase.kind !== "files" && curPhase.kind !== "reconcile", lastStepAt: r.lastStepAt?.toISOString() ?? null, reconciliation: (r.reconciliation as Record<string, unknown> | null) ?? null,
  };
}

const topNames = (spec: Spec) => spec.map((x) => (typeof x === "string" ? x : x[0]));

export async function jobberView(): Promise<JobberView> {
  await owner();
  const [connection, latest, runs, undoId, raw, synced] = await Promise.all([
    connectionInfo(),
    // The run shown on the card: whichever was worked on last (an undo of an older run shows that run).
    activeRun().then((a) => a ?? db.jobberRun.findFirst({ orderBy: [{ lastStepAt: { sort: "desc", nulls: "last" } }, { startedAt: "desc" }] })),
    db.jobberRun.findMany({ orderBy: { startedAt: "desc" }, take: 10 }),
    undoableRunId(),
    db.jobberRaw.groupBy({ by: ["entity"], _count: true, orderBy: { entity: "asc" } }),
    db.jobberRun.count({ where: { mode: { in: ["full", "incremental"] }, status: "done" } }),
  ]);
  const [failures, previews] = latest ? await Promise.all([
    db.jobberRunItem.findMany({ where: { runId: latest.id, action: { in: ["failed", "kept"] } }, orderBy: { createdAt: "desc" }, take: 60, select: { entity: true, jobberId: true, error: true } }),
    latest.mode === "dry_run" ? db.jobberRunItem.findMany({ where: { runId: latest.id, action: { in: ["would_create", "would_update"] } }, orderBy: { createdAt: "asc" }, take: 120, select: { entity: true, action: true, jobberId: true, before: true } }) : [],
  ]) : [[], []];
  let fields: JobberView["fields"] = null;
  if (connection.connected) {
    const schema = await loadSchema().catch(() => null);
    if (schema) fields = PHASES.filter((p) => p.kind !== "files" && p.kind !== "reconcile" && p.kind !== "notes").map((p) => {
      const root = rootField(schema, p.roots), type = root ? nodeType(schema, root) : null;
      const have = type ? typeFields(schema, type) : [];
      return { label: p.label, type, available: have.length, missing: type ? topNames(p.spec).filter((n) => !have.includes(n)) : ["(no list in this API version)"] };
    });
  }
  const tally = (s: unknown, k: keyof EntityStats) => Object.values((s ?? {}) as Record<string, EntityStats>).reduce((a, x) => a + (Number(x?.[k]) || 0), 0);
  return {
    configured: jobberConfigured(), connection, storage: storageKind(),
    run: latest ? runView(latest) : null, failures, previews,
    history: runs.map((r) => ({ id: r.id, mode: r.mode, status: r.status, startedAt: r.startedAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null,
      created: tally(r.stats, "created"), updated: tally(r.stats, "updated"), failed: tally(r.stats, "failed") })),
    undoId, canSync: synced > 0, backup: raw.map((r) => ({ entity: r.entity, count: r._count })),
    fields,
  };
}

/** The dashboard calls this every few seconds while a run is active: it does a short step itself (in case the background worker isn't running) and returns the new state. */
export async function driveJobber(): Promise<JobberView> {
  await owner();
  await step(6000).catch((e) => console.error("jobber step from dashboard", e));
  return jobberView();
}

export async function startJobberRun(mode: Mode): Promise<{ error?: string }> {
  const s = await owner();
  try {
    if (!(await connectionInfo()).connected) return { error: "Connect Jobber first." };
    const run = await startRun(mode, s.user.id);
    await audit(s.user.id, "jobber", run.id, `run_${mode}`);
    await kickBackground();
    return {};
  } catch (e) { return fail(e); }
}

export async function controlJobberRun(id: string, what: "pause" | "resume" | "cancel" | "undo"): Promise<{ error?: string }> {
  const s = await owner();
  try {
    if (what === "pause") await pauseRun(id);
    if (what === "cancel") await cancelRun(id);
    if (what === "resume") { await resumeRun(id); await kickBackground(); }
    if (what === "undo") { await startRollback(id); await kickBackground(); }
    await audit(s.user.id, "jobber", id, `run_${what}`);
    return {};
  } catch (e) { return fail(e); }
}

/** Skip the rest of the step a running migration is on, e.g. Clients that are already in RyzeOS. */
export async function skipJobberStep(id: string, phase: number): Promise<{ error?: string }> {
  const s = await owner();
  try {
    await requestSkip(id, phase);
    await audit(s.user.id, "jobber", id, "run_skip", { phase: PHASES[phase]?.key });
    return {};
  } catch (e) { return fail(e); }
}

export async function disconnectJobber(): Promise<{ error?: string }> {
  const s = await owner();
  if (await activeRun()) return { error: "Pause or cancel the running migration first." };
  await forgetTokens();
  await audit(s.user.id, "jobber", "oauth", "disconnect");
  return {};
}

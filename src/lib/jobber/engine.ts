/**
 * The Jobber migration run: pulls every record page by page, saves a raw copy, maps it into RyzeOS, downloads files,
 * then checks totals against Jobber. It works in short steps (a web request on Netlify only gets a few seconds), and a
 * cursor saved after every page means a step can stop anywhere and the next one carries on. Steps come from the
 * dashboard while it's open, and from a Netlify background function so it keeps going when nobody is watching.
 *
 * Every change is written to JobberRunItem (created rows, and the old values of updated ones) so a run can be undone.
 * Dry runs save the raw backup and report what would change, but write nothing else.
 */
import "server-only";
import { Prisma, type PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { db } from "../db";
import { clearSchemaCache, gql, loadSchema, nodeType, OutOfTime, QueryTooCostly, QueryTooSlow, rootField, SchemaChanged, select, updatedFilter, type Cost, type SchemaMap, type Spec } from "./api";
import { PHASES, SINGULAR, VISIT, type Phase } from "./entities";
import { deleteFile, putFile } from "./storage";
import { deleteParts, putParts } from "../photos";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;

export type Mode = "full" | "incremental" | "dry_run";
export type EntityStats = { fetched: number; created: number; updated: number; unchanged: number; failed: number; skipped: number; total?: number | null;
  /** The owner skipped the rest of this step (Skip button); a later full run fills it in */
  skippedPhase?: boolean };
export type Cursor = { phase: number; after: string | null; pageSize: number; failures: number; lastCost?: number; rawAfter?: string | null; rollback?: boolean; notes?: string[];
  /** Why the last step stopped early without an error (e.g. waiting for Jobber's rate limit), and when */
  wait?: { why: string; at: string };
  /** The last few steps (newest first), shown under "Recent steps" so a slow run can be diagnosed from a screenshot */
  log?: StepLog[];
  /** A notes step stopped partway through one record's long list of notes: carry on from here next step (saved as it goes,
   *  so a client with hundreds of notes finishes over several steps instead of starting over every step). done = all its
   *  lists are in; the record is marked finished when its page comes round again. */
  drain?: { id: string; clientId: string | null; list: string; after: string | null; read?: number; done?: boolean } };
export type StepLog = { at: string; ms: number; phase: string; size: number; read: number; note: string };

const ACTIVE = ["running", "rolling_back"];
const SAMPLE = 15; // dry-run previews kept per entity

type Kind = "customer" | "property" | "quote" | "job" | "invoice" | "user" | "product" | "visit";
const KIND_MODEL: Record<Kind, string> = { customer: "customer", property: "property", quote: "quote", job: "job", invoice: "invoice", user: "user", product: "product", visit: "visit" };
const KIND_ENTITY: Record<Kind, string> = { customer: "clients", property: "properties", quote: "quotes", job: "jobs", invoice: "invoices", user: "users", product: "products", visit: "visits" };
const MODEL_KIND: Record<string, Kind> = Object.fromEntries(Object.entries(KIND_MODEL).map(([k, m]) => [m, k as Kind]));

type Delegate = { findUnique: (a: object) => Promise<Any | null>; findMany: (a: object) => Promise<Any[]>; create: (a: object) => Promise<Any>; update: (a: object) => Promise<Any>; delete: (a: object) => Promise<Any>; count: (a?: object) => Promise<number> };
const delegate = (model: string) => (db as unknown as Record<string, Delegate>)[model];

/** Json columns per model (restoring a null into one needs Prisma.DbNull). */
const JSON_FIELDS = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name[0].toLowerCase() + m.name.slice(1), new Set(m.fields.filter((f) => f.type === "Json").map((f) => f.name))]));

const norm = (v: unknown): unknown => {
  if (v === undefined || v === null || v === "") return null;
  if (v instanceof Prisma.Decimal) return Number(v.toFixed(4));
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object" && v && "toFixed" in v) return Number((v as { toFixed: (n: number) => string }).toFixed(4));
  if (typeof v === "object") return JSON.stringify(v);
  return v;
};
const plain = (v: unknown): unknown => (v instanceof Date ? v.toISOString() : v instanceof Prisma.Decimal ? v.toString() : v && typeof v === "object" && "toFixed" in (v as object) ? String(v) : v ?? null);
const emptyStats = (): EntityStats => ({ fetched: 0, created: 0, updated: 0, unchanged: 0, failed: 0, skipped: 0 });
const hashOf = (o: unknown) => createHash("sha1").update(JSON.stringify(o)).digest("hex");
const errText = (e: unknown) => {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return `Already used in RyzeOS by another record (${String((e.meta?.target as string[] | undefined)?.join(", ") ?? "unique field")}). Check for a RyzeOS record with the same number.`;
  return String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 300);
};

// ───────────── The context mappers write through ─────────────

export type PutOpts = { fillOnly?: string[]; createOnly?: string[]; existingId?: string; addTags?: string[]; child?: boolean };

export class Ctx {
  db: PrismaClient = db;
  maps: Partial<Record<Kind, Map<string, string>>> = {};
  stageIds: Record<string, string> | null = null;
  samples: Record<string, number> = {};
  /** What the step is doing right now, for the watchdog's message */
  where = "starting";
  constructor(public run: { id: string; mode: Mode }, public stats: Record<string, EntityStats>, public notes: string[]) {}
  get dry() { return this.run.mode === "dry_run"; }
  s(entity: string) { return (this.stats[entity] ??= emptyStats()); }
  skip(entity: string) { this.s(entity).skipped++; }
  note(_entity: string, text: string) { if (this.notes.length < 200 && !this.notes.includes(text)) this.notes.push(text); }

  async item(entity: string, jobberId: string, action: string, extra: { model?: string; rowId?: string; before?: unknown; error?: string } = {}) {
    if (action.startsWith("would_") || action === "unchanged") {
      const k = `${entity}:${action}`;
      if ((this.samples[k] = (this.samples[k] ?? (await db.jobberRunItem.count({ where: { runId: this.run.id, entity, action } }))) + 1) > SAMPLE) return;
    }
    await db.jobberRunItem.create({ data: { runId: this.run.id, entity, jobberId, action, model: extra.model, rowId: extra.rowId,
      before: extra.before === undefined ? undefined : (extra.before as Prisma.InputJsonValue), error: extra.error } });
  }

  async fail(entity: string, jobberId: string, error: string) {
    this.s(entity).failed++;
    await this.item(entity, jobberId, "failed", { error });
  }

  /** Jobber id → RyzeOS id, filled one lookup at a time. (Loading every customer and property up front took seconds
   *  on each short step, which pushed steps past Netlify's time limit once there were ~30,000 of them.) */
  private async map(kind: Kind) {
    return (this.maps[kind] ??= new Map<string, string>());
  }

  /** RyzeOS id for a Jobber id. In a dry run a record that would be created resolves to a placeholder. */
  async resolve(kind: Kind, jobberId?: string | null): Promise<string | null> {
    if (!jobberId) return null;
    const cache = await this.map(kind);
    const hit = cache.get(jobberId);
    if (hit) return hit;
    const row = await delegate(KIND_MODEL[kind]).findUnique({ where: { jobberId }, select: { id: true } });
    if (row) { cache.set(jobberId, row.id as string); return row.id as string; }
    if (this.dry && (await db.jobberRaw.findUnique({ where: { entity_jobberId: { entity: KIND_ENTITY[kind], jobberId } }, select: { id: true } }))) return `dry:${jobberId}`;
    return null;
  }

  /**
   * Creates or updates the row for a Jobber record. Returns its RyzeOS id (null if it failed).
   * fillOnly fields are only written when RyzeOS has nothing there; createOnly fields only on create.
   */
  async put(entity: string, jobberId: string, model: string, data: Any, opts: PutOpts = {}): Promise<string | null> {
    const st = this.s(entity), d = delegate(model);
    const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
    const jsonFields = JSON_FIELDS.get(model) ?? new Set<string>();
    const forWrite = (o: Any) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === null && jsonFields.has(k) ? Prisma.DbNull : v]));
    try {
      const existing = opts.existingId ? await d.findUnique({ where: { id: opts.existingId } }) : await d.findUnique({ where: { jobberId } });
      if (!existing) {
        if (opts.existingId) return null;
        if (Object.values(clean).some((v) => typeof v === "string" && v.startsWith("dry:")) && !this.dry) throw new Error("Linked record missing");
        const createData = { ...clean, jobberId, ...(opts.addTags?.length ? { tags: opts.addTags } : {}) };
        if (this.dry) {
          if (!opts.child) st.created++;
          await this.item(entity, jobberId, "would_create", { model, before: JSON.parse(JSON.stringify(createData)) });
          return `dry:${jobberId}`;
        }
        const row = await d.create({ data: forWrite(createData) });
        if (!opts.child) st.created++;
        await this.item(entity, jobberId, "created", { model, rowId: row.id });
        const kind = MODEL_KIND[model];
        if (kind) (await this.map(kind)).set(jobberId, row.id);
        return row.id as string;
      }
      const changes: Any = {}, before: Any = {};
      for (const [k, v] of Object.entries(clean)) {
        if (opts.createOnly?.includes(k)) continue;
        if (opts.fillOnly?.includes(k) && norm(existing[k]) !== null) continue;
        if (norm(existing[k]) !== norm(v)) { changes[k] = v; before[k] = plain(existing[k]); }
      }
      if (opts.addTags?.length) {
        const tags = (existing.tags as string[] | undefined) ?? [];
        const extra = opts.addTags.filter((t) => !tags.includes(t));
        if (extra.length) { changes.tags = [...tags, ...extra]; before.tags = tags; }
      }
      const kind = MODEL_KIND[model];
      if (kind && existing.jobberId) (await this.map(kind)).set(jobberId, existing.id);
      if (!Object.keys(changes).length) { if (!opts.child) st.unchanged++; return existing.id as string; }
      if (this.dry) {
        if (!opts.child) st.updated++;
        await this.item(entity, jobberId, "would_update", { model, rowId: existing.id, before: { from: before, to: JSON.parse(JSON.stringify(changes)) } });
        return existing.id as string;
      }
      await d.update({ where: { id: existing.id }, data: forWrite(changes) });
      if (!opts.child) st.updated++;
      await this.item(entity, jobberId, "updated", { model, rowId: existing.id, before });
      return existing.id as string;
    } catch (e) {
      await this.fail(entity, jobberId, errText(e));
      return null;
    }
  }

  /** Saves a raw copy (nested records like payments and notes get their own rows too). */
  async seenThisRun(entity: string, jobberId: string) {
    const row = await db.jobberRaw.findUnique({ where: { entity_jobberId: { entity, jobberId } }, select: { lastRunId: true } });
    return row?.lastRunId === this.run.id;
  }

  async raw(entity: string, node: Any) {
    if (!node?.id) return null;
    const hash = hashOf(node);
    const prev = await db.jobberRaw.findUnique({ where: { entity_jobberId: { entity, jobberId: node.id } }, select: { hash: true, mappedHash: true, lastRunId: true } });
    // Already read in this run: the page was cut short and fetched again. The caller doesn't count it twice.
    const seen = prev?.lastRunId === this.run.id;
    if (prev && prev.hash === hash && !seen) await db.jobberRaw.update({ where: { entity_jobberId: { entity, jobberId: node.id } }, data: { lastRunId: this.run.id } });
    if (prev?.hash !== hash) {
      const jobberUpdatedAt = node.updatedAt ? new Date(node.updatedAt) : null;
      await db.jobberRaw.upsert({ where: { entity_jobberId: { entity, jobberId: node.id } },
        update: { data: node, hash, lastRunId: this.run.id, fetchedAt: new Date(), jobberUpdatedAt },
        create: { entity, jobberId: node.id, data: node, hash, firstRunId: this.run.id, lastRunId: this.run.id, jobberUpdatedAt } });
    }
    return { hash, mappedHash: prev?.mappedHash ?? null, seen };
  }

  async stage(key: string) {
    if (!this.stageIds) this.stageIds = Object.fromEntries((await db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, select: { key: true, id: true } })).map((s) => [s.key, s.id]));
    return this.stageIds[key] ?? this.stageIds.newly_sold ?? null;
  }

  /** Jobber's salesperson becomes the customer's assigned rep, only when nobody is assigned yet. */
  async salesperson(customerId: string, sp?: Any | null) {
    if (this.dry || !sp?.id || customerId.startsWith("dry:")) return;
    const userId = await this.resolve("user", sp.id);
    if (!userId) return;
    const r = await db.customer.updateMany({ where: { id: customerId, assignedToId: null }, data: { assignedToId: userId } });
    if (r.count) await this.item("clients", sp.id, "updated", { model: "customer", rowId: customerId, before: { assignedToId: null } });
  }

  async setLeadSource(customerId: string, raw: string) {
    const ALIAS: Record<string, string> = { event: "Events", events: "Events", referral: "Referral", website: "Website" };
    const name = ALIAS[raw.toLowerCase()] ?? raw;
    const n = name.toLowerCase();
    const channel = /event|show|fair/.test(n) ? "events" : /facebook|instagram|meta/.test(n) ? "meta" : /google/.test(n) ? "google" : /referr/.test(n) ? "referral" : /web/.test(n) ? "web" : "other";
    const src = await db.leadSource.upsert({ where: { name }, update: {}, create: { name, channel } });
    const r = await db.customer.updateMany({ where: { id: customerId, leadSourceId: null }, data: { leadSourceId: src.id } });
    if (r.count) await this.item("clients", customerId, "updated", { model: "customer", rowId: customerId, before: { leadSourceId: null } });
  }

  async queueFile(f: { parent: string; parentJobberId: string; customerId: string | null; jobId: string | null; quoteId: string | null; invoiceId: string | null; file: Any }) {
    const st = this.s("files");
    if (!f.file?.id) return;
    const existing = await db.jobberFile.findUnique({ where: { jobberId: f.file.id }, select: { id: true, status: true } });
    if (existing?.status === "saved") { st.unchanged++; return; }
    if (this.dry) { st.created++; return; }
    const data = { customerId: f.customerId, jobId: f.jobId, quoteId: f.quoteId, invoiceId: f.invoiceId, parentEntity: f.parent, parentJobberId: f.parentJobberId,
      fileName: String(f.file.fileName ?? "file").slice(0, 200), contentType: f.file.contentType ?? null, sizeBytes: f.file.fileSize == null ? null : Math.round(Number(f.file.fileSize)),
      sourceUrl: f.file.url ?? null, jobberCreatedAt: f.file.createdAt ? new Date(f.file.createdAt) : null };
    if (existing) { await db.jobberFile.update({ where: { id: existing.id }, data: { ...data, status: "pending", attempts: 0 } }); return; }
    const row = await db.jobberFile.create({ data: { ...data, jobberId: f.file.id } });
    st.fetched++;
    await this.item("files", f.file.id, "created", { model: "jobberFile", rowId: row.id });
  }
}

// ───────────── Running a step ─────────────

type RunRow = NonNullable<Awaited<ReturnType<typeof db.jobberRun.findFirst>>>;

export async function activeRun() {
  return db.jobberRun.findFirst({ where: { status: { in: ACTIVE } }, orderBy: { startedAt: "desc" } });
}

export async function startRun(mode: Mode, userId: string) {
  if (await activeRun()) throw new Error("A migration is already running. Pause or cancel it first.");
  let since: Date | null = null;
  if (mode === "incremental") {
    const last = await db.jobberRun.findFirst({ where: { mode: { in: ["full", "incremental"] }, status: "done" }, orderBy: { startedAt: "desc" } });
    if (!last) throw new Error("Run a full migration first; the sync picks up changes since then.");
    since = new Date(last.startedAt.getTime() - 15 * 60_000); // overlap so nothing slips between runs
  }
  const cursor: Cursor = { phase: 0, after: null, pageSize: PHASES[0].pageSize, failures: 0 };
  return db.jobberRun.create({ data: { mode, since, cursor, createdById: userId } });
}

/** Holds the run for one step, so the dashboard and the background function never work on it at the same time. */
async function lease(id: string, ms: number) {
  const now = new Date();
  const r = await db.jobberRun.updateMany({ where: { id, status: { in: ACTIVE }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] }, data: { lockedUntil: new Date(now.getTime() + ms + 20_000), lastStepAt: now } });
  return r.count === 1;
}

/**
 * Works on the active run for about `budgetMs`. Returns whether a run is still active.
 * Safe to call from several places at once: only the caller holding the lease does anything.
 */
export async function step(budgetMs = 7000): Promise<{ active: boolean; runId?: string }> {
  const found = await activeRun();
  if (!found) return { active: false };
  const run = found;
  if (!(await lease(run.id, budgetMs))) return { active: true, runId: run.id };
  const t0 = Date.now();
  const deadline = t0 + budgetMs;
  const cursor = { ...(run.cursor as Cursor) };
  const stats = { ...((run.stats ?? {}) as Record<string, EntityStats>) };
  cursor.notes ??= [];
  const ctx = new Ctx({ id: run.id, mode: run.mode as Mode }, stats, cursor.notes);
  let status = run.status, error: string | null = null, reconciliation: Prisma.InputJsonValue | undefined;
  // Watchdog: Netlify cuts a request off at about 10 s and a cut-off step saves nothing, so a page that always runs long
  // would repeat forever with no message. Shortly after the budget, say what it was doing and try a smaller page next.
  const start = { ...(run.cursor as Cursor) };
  let ended = false;
  const watchdog = setTimeout(() => {
    if (ended) return;
    const smaller: Cursor = { ...start, pageSize: Math.max(1, Math.floor((start.pageSize || 2) / 2)), lastCost: undefined, failures: (start.failures ?? 0) + 1 };
    smaller.log = [{ at: new Date(t0).toISOString(), ms: Date.now() - t0, phase: PHASES[start.phase]?.label ?? "", size: start.pageSize, read: 0, note: `ran long: ${ctx.where}` }, ...(start.log ?? [])].slice(0, 8);
    console.error("Jobber migration step ran long", run.id, ctx.where);
    db.jobberRun.updateMany({ where: { id: run.id, status: { in: ACTIVE } }, data: {
      cursor: smaller as Prisma.InputJsonValue, lockedUntil: null,
      error: `A step ran too long (${ctx.where}). Trying ${smaller.pageSize} at a time.`,
      ...(smaller.failures >= 12 ? { status: "paused" } : {}),
    } }).catch(() => {});
  }, budgetMs + 1800);
  try {
    if (cursor.rollback) { if (await rollbackStep(run, deadline)) status = "rolled_back"; }
    else {
      // Skip button: kept outside the run row, because a step in progress saves its own copy of the cursor.
      const skip = await db.setting.findUnique({ where: { key: skipKey(run.id) } });
      if (skip) {
        await db.setting.delete({ where: { key: skipKey(run.id) } }).catch(() => {});
        const p = PHASES[cursor.phase];
        if (p && (skip.value as { phase?: number })?.phase === cursor.phase) {
          stats[p.key] = { ...(stats[p.key] ?? emptyStats()), skippedPhase: true };
          cursor.phase++; cursor.after = null; cursor.rawAfter = null; cursor.drain = undefined; cursor.failures = 0; cursor.pageSize = PHASES[cursor.phase]?.pageSize ?? 0; cursor.lastCost = undefined; cursor.wait = undefined;
          await save();
        }
      }
      ctx.where = "loading Jobber's field list";
      const schema = await loadSchema(deadline);
      while (Date.now() < deadline - 1500 && cursor.phase < PHASES.length) {
        const phase = PHASES[cursor.phase];
        let finished = false;
        if (phase.kind === "files") finished = await filesStep(ctx, cursor, deadline, schema);
        else if (phase.kind === "reconcile") { if (run.mode !== "dry_run") reconciliation = (await reconcile(stats)) as Prisma.InputJsonValue; finished = true; }
        else finished = await pageStep(ctx, run, phase, cursor, deadline, schema);
        await save();
        if (finished) { cursor.phase++; cursor.after = null; cursor.rawAfter = null; cursor.drain = undefined; cursor.failures = 0; cursor.pageSize = PHASES[cursor.phase]?.pageSize ?? 0; cursor.lastCost = undefined; }
      }
      if (cursor.phase >= PHASES.length) status = "done";
    }
  } catch (e) {
    if (e instanceof SchemaChanged) clearSchemaCache();
    else if (e instanceof OutOfTime) cursor.wait = { why: e.message, at: new Date().toISOString() };
    else {
      cursor.failures = (cursor.failures ?? 0) + 1;
      error = errText(e);
      console.error("Jobber migration step failed", run.id, e);
      // A page that keeps failing pauses the run (Resume tries again) rather than skipping data.
      if (cursor.failures >= 5) status = "paused";
    }
  }
  ended = true;
  clearTimeout(watchdog);
  const readNow = Object.values(stats).reduce((a, x) => a + (x.fetched ?? 0), 0), readBefore = Object.values((run.stats ?? {}) as Record<string, EntityStats>).reduce((a, x) => a + (x.fetched ?? 0), 0);
  cursor.log = [{ at: new Date(t0).toISOString(), ms: Date.now() - t0, phase: PHASES[start.phase]?.label ?? "", size: start.pageSize, read: readNow - readBefore,
    note: error ?? cursor.wait?.why ?? "" }, ...(cursor.log ?? [])].slice(0, 8);
  await save(true);
  return { active: ACTIVE.includes(status), runId: run.id };

  async function save(release = false) {
    await db.jobberRun.update({ where: { id: run.id }, data: {
      cursor: cursor as Prisma.InputJsonValue, stats: stats as Prisma.InputJsonValue, ...(release ? { lockedUntil: null } : {}),
      ...(release ? { status, error, ...(reconciliation ? { reconciliation } : {}), ...(status !== run.status && !ACTIVE.includes(status) ? { finishedAt: new Date() } : {}), ...(status === "rolled_back" ? { rolledBackAt: new Date() } : {}) } : {}),
    } });
  }
}

/** One page of a records or notes phase. Returns true when the phase is finished. */
async function pageStep(ctx: Ctx, run: RunRow, phase: Phase, cursor: Cursor, deadline: number, schema: SchemaMap | null): Promise<boolean> {
  const root = rootField(schema, phase.roots);
  if (!root) { ctx.note(phase.key, `Jobber's API (this version) has no ${phase.label.toLowerCase()} list; skipped`); return true; }
  const st = ctx.s(phase.key);
  let spec: Spec = phase.spec;
  if (phase.key === "jobs" && !rootField(schema, ["visits"])) spec = [...spec, ["visits", VISIT, { first: 10 }]];
  const nodeT = nodeType(schema, root);
  // Finish a record whose notes were cut off last step before reading anything else: it gets the whole step and Jobber's points.
  if (phase.kind === "notes" && cursor.drain && !cursor.drain.done) await resumeDrain(ctx, phase, cursor, deadline, schema, nodeT);
  const filter = run.mode === "incremental" && phase.incremental && run.since ? updatedFilter(schema, root, run.since.toISOString()) : undefined;
  const args = [`first: ${cursor.pageSize}`, cursor.after ? `after: ${JSON.stringify(cursor.after)}` : "", filter ? `filter: ${toLiteral(filter)}` : ""].filter(Boolean).join(", ");
  const conn = schema?.types[schema.types[schema.queryType]?.fields[root]?.type ?? ""];
  const query = `query { ${root}(${args}) { nodes { ${select(schema, nodeT, spec)} } pageInfo { hasNextPage endCursor }${!conn || conn.fields.totalCount ? " totalCount" : ""} } }`;
  let res: { data: Any; cost?: Cost };
  ctx.where = `asking Jobber for ${cursor.pageSize} ${phase.label.toLowerCase()}`;
  try {
    res = await gql<Any>(query, {}, { deadline, expectCost: cursor.lastCost });
  } catch (e) {
    if ((e instanceof QueryTooCostly || e instanceof QueryTooSlow) && cursor.pageSize > 1) {
      cursor.pageSize = Math.max(1, Math.floor(cursor.pageSize / 2));
      cursor.wait = { why: `${e.message}; asking for ${cursor.pageSize} at a time`, at: new Date().toISOString() };
      return false;
    }
    throw e;
  }
  cursor.lastCost = res.cost?.requestedQueryCost;
  const page = res.data[root] as { nodes: Any[]; pageInfo: { hasNextPage: boolean; endCursor: string | null }; totalCount?: number };
  if (!cursor.after && page.totalCount != null && phase.kind !== "notes") st.total = page.totalCount;
  for (const node of page.nodes ?? []) {
    // Over time: stop mid-page (Netlify cuts a request off at about 10 s). Records already mapped are skipped quickly when the page is re-fetched.
    if (Date.now() > deadline) throw new OutOfTime();
    // Already handled in this run (mapped or failed): the page was cut short and fetched again. Skip it before
    // fetching the rest of its line items, or a page of big quotes is redone every step and never finishes.
    if (node?.id && (await ctx.seenThisRun(phase.key, node.id))) continue;
    ctx.where = `reading the rest of a record's lists from Jobber (${phase.label.toLowerCase()})`;
    const resumed = cursor.drain?.done && cursor.drain.id === node?.id;
    if (!resumed) await drain(phase, node, spec, schema, nodeT, deadline, phase.kind === "notes" ? { ctx, cursor } : undefined);
    ctx.where = `saving ${phase.label.toLowerCase()} into RyzeOS`;
    const r = await ctx.raw(phase.key, node);
    st.fetched++;
    if (r && !ctx.dry && r.mappedHash === r.hash) { if (phase.kind !== "notes") st.unchanged++; continue; }
    const failedBefore = Object.values(ctx.stats).reduce((a, x) => a + x.failed, 0);
    try {
      await phase.map?.(ctx, node);
      // Only mark it mapped when nothing failed, so the next run tries a failed record again.
      if (!ctx.dry && Object.values(ctx.stats).reduce((a, x) => a + x.failed, 0) === failedBefore) await db.jobberRaw.update({ where: { entity_jobberId: { entity: phase.key, jobberId: node.id } }, data: { mappedHash: r?.hash } });
    } catch (e) { await ctx.fail(phase.key, node.id, errText(e)); }
    if (resumed) cursor.drain = undefined;
  }
  cursor.failures = 0;
  cursor.wait = undefined;
  cursor.after = page.pageInfo?.endCursor ?? null;
  return !page.pageInfo?.hasNextPage;
}

const toLiteral = (v: unknown): string => (v && typeof v === "object" ? `{${Object.entries(v).map(([k, x]) => `${k}: ${toLiteral(x)}`).join(", ")}}` : JSON.stringify(v));

/** A nested list (line items, payments, notes…) longer than one page: fetch the rest through the single-record query. */
async function drain(phase: Phase, node: Any, spec: Spec, schema: SchemaMap | null, nodeT: string | null, deadline: number, keep?: { ctx: Ctx; cursor: Cursor }) {
  const singular = phase.singular || SINGULAR[phase.key];
  for (const item of spec) {
    if (typeof item === "string" || !item[2]?.first) continue;
    const [name, sub] = item;
    let conn = node[name] as { nodes: Any[]; pageInfo?: { hasNextPage: boolean; endCursor: string | null } } | undefined;
    // Notes steps: save what's been read so far and carry on from here next step, instead of starting the record over.
    const checkpoint = async () => {
      if (!keep || !conn?.pageInfo) return;
      await phase.map?.(keep.ctx, node);
      keep.cursor.drain = { id: node.id, clientId: phase.parent === "clients" ? node.id : node.client?.id ?? null, list: name, after: conn.pageInfo.endCursor };
    };
    for (let i = 0; conn?.pageInfo?.hasNextPage && (keep || i < 40); i++) {
      // Netlify cuts a step off at about 10 s, and a cut-off step saves nothing: stop in time instead (the record is redone next step).
      if (Date.now() > (keep ? deadline - 1500 : deadline)) { await checkpoint(); throw new OutOfTime(); }
      const q = `query { ${singular}(id: ${JSON.stringify(node.id)}) { ${select(schema, nodeT, [[name, sub, { first: keep ? NOTE_PAGE : 50, after: conn.pageInfo.endCursor }]])} } }`;
      let r: { data: Any };
      try { r = await gql<Any>(q, {}, { deadline: deadline + 500 }); }
      catch (e) { if (e instanceof OutOfTime) await checkpoint(); throw e; }
      const more = r.data[singular]?.[name];
      if (!more) break;
      node[name] = { nodes: [...conn.nodes, ...(more.nodes ?? [])], pageInfo: more.pageInfo };
      conn = node[name];
    }
  }
}

const NOTE_PAGE = 25;

/** Carries on reading one record's notes from where the last step stopped (cursor.drain), saving each page as it comes. */
async function resumeDrain(ctx: Ctx, phase: Phase, cursor: Cursor, deadline: number, schema: SchemaMap | null, nodeT: string | null) {
  const d = cursor.drain!;
  const lists = phase.spec.filter((x): x is [string, Spec, Record<string, unknown>] => typeof x !== "string" && !!x[2]?.first);
  ctx.where = `reading the rest of one record's notes from Jobber (${phase.label.toLowerCase()})`;
  for (let li = Math.max(0, lists.findIndex(([n]) => n === d.list)); li < lists.length; li++) {
    const [name, sub] = lists[li];
    if (name !== d.list) { d.list = name; d.after = null; }
    for (;;) {
      if (Date.now() > deadline - 1500) throw new OutOfTime(`Reading one record with many notes (${d.read ?? 0} more so far); carries on next step`);
      const q = `query { ${phase.singular}(id: ${JSON.stringify(d.id)}) { ${select(schema, nodeT, [[name, sub, { first: NOTE_PAGE, ...(d.after ? { after: d.after } : {}) }]])} } }`;
      const r = await gql<Any>(q, {}, { deadline: deadline + 500 });
      const more = r.data[phase.singular]?.[name] as { nodes?: Any[]; pageInfo?: { hasNextPage: boolean; endCursor: string | null } } | undefined;
      d.read = (d.read ?? 0) + (more?.nodes?.length ?? 0);
      if (more?.nodes?.length) await phase.map?.(ctx, { id: d.id, client: d.clientId ? { id: d.clientId } : null, [name]: { nodes: more.nodes } });
      if (!more?.pageInfo?.hasNextPage) break;
      d.after = more.pageInfo.endCursor;
    }
  }
  d.done = true;
}

// ───────────── Files ─────────────

const IMAGE = /^image\/(jpe?g|png|gif|webp|heic|heif)$/i;
const MAX_FILE = 60 * 1024 * 1024;

async function filesStep(ctx: Ctx, cursor: Cursor, deadline: number, schema: SchemaMap | null): Promise<boolean> {
  if (ctx.dry) return true;
  const st = ctx.s("files");
  const batch = await db.jobberFile.findMany({ where: { status: "pending", attempts: { lt: 4 } }, orderBy: { createdAt: "asc" }, take: cursor.pageSize || 4 });
  if (!batch.length) return true;
  for (const f of batch) {
    if (Date.now() > deadline - 2000) throw new OutOfTime();
    try {
      let res = f.sourceUrl ? await fetch(f.sourceUrl, { signal: AbortSignal.timeout(20_000) }) : null;
      if (!res || !res.ok) {
        // Jobber's links expire; ask Jobber for a fresh one.
        const url = await freshUrl(f, schema, deadline);
        res = url ? await fetch(url, { signal: AbortSignal.timeout(20_000) }) : null;
      }
      if (!res?.ok) throw new Error(`Download failed (${res?.status ?? "no link"})`);
      const size = Number(res.headers.get("content-length") ?? 0);
      if (size > MAX_FILE) throw new Error(`Too big to copy automatically (${Math.round(size / 1e6)} MB); download it from Jobber by hand`);
      const bytes = Buffer.from(await res.arrayBuffer());
      const type = f.contentType || res.headers.get("content-type") || "application/octet-stream";
      if (IMAGE.test(type) && f.customerId) {
        // Photos go on the customer's Photos tab like any other photo.
        const photo = await db.jobPhoto.create({ data: { customerId: f.customerId, jobId: f.jobId, phase: ["quotes", "requests"].includes(f.parentEntity) ? "site_survey" : "during",
          caption: `${f.fileName} (from Jobber)`, mime: type, sizeBytes: bytes.length, takenAt: f.jobberCreatedAt, createdAt: f.jobberCreatedAt ?? undefined } });
        const inBlobs = await putParts(photo.id, { data: bytes });
        if (inBlobs) await db.jobPhoto.update({ where: { id: photo.id }, data: { blob: true } });
        else await db.jobPhoto.update({ where: { id: photo.id }, data: { data: bytes } });
        await ctx.item("files", f.jobberId, "created", { model: "jobPhoto", rowId: photo.id });
        await db.jobberFile.update({ where: { id: f.id }, data: { status: "saved", storage: "photo", photoId: photo.id, sizeBytes: bytes.length, contentType: type, sourceUrl: null, error: null } });
      } else {
        const safe = f.fileName.replace(/[^\w.\-]+/g, "_").slice(-120);
        const saved = await putFile(`jobber/${f.customerId ?? "unlinked"}/${f.id}-${safe}`, bytes, type);
        await db.jobberFile.update({ where: { id: f.id }, data: { status: "saved", storage: saved.storage, storageKey: saved.storageKey, data: saved.storage === "db" ? bytes : null, sizeBytes: bytes.length, contentType: type, sourceUrl: null, error: null } });
      }
      st.created++;
    } catch (e) {
      if (e instanceof OutOfTime) throw e;
      const attempts = f.attempts + 1;
      await db.jobberFile.update({ where: { id: f.id }, data: { attempts, error: errText(e), status: attempts >= 4 ? "failed" : "pending" } });
      if (attempts >= 4) await ctx.fail("files", f.jobberId, `${f.fileName}: ${errText(e)}`);
    }
  }
  return false;
}

async function freshUrl(f: { jobberId: string; parentEntity: string; parentJobberId: string }, schema: SchemaMap | null, deadline: number) {
  const phase = PHASES.find((p) => p.key === `notes_${f.parentEntity}`);
  if (!phase) return null;
  const nodeT = nodeType(schema, rootField(schema, phase.roots) ?? "");
  const q = `query { ${phase.singular}(id: ${JSON.stringify(f.parentJobberId)}) { ${select(schema, nodeT, [["notes", [["fileAttachments", ["id", "url"], { first: 50 }]], { first: 50 }], ["noteAttachments", ["id", "url"], { first: 50 }]])} } }`;
  const r = await gql<Any>(q, {}, { deadline });
  const parent = r.data[phase.singular];
  const all = [...(parent?.noteAttachments?.nodes ?? []), ...((parent?.notes?.nodes ?? []) as Any[]).flatMap((n) => n.fileAttachments?.nodes ?? [])];
  const url = all.find((a: Any) => a.id === f.jobberId)?.url ?? null;
  if (url) await db.jobberFile.update({ where: { jobberId: f.jobberId }, data: { sourceUrl: url } });
  return url;
}

// ───────────── Reconciliation ─────────────

const sum = (xs: (number | null | undefined)[]) => Math.round(xs.reduce<number>((a, b) => a + (Number(b) || 0), 0) * 100) / 100;

/** Compares what Jobber reported with what RyzeOS now holds: record counts, invoice money, payments, and anything left to do by hand. */
export async function reconcile(stats: Record<string, EntityStats>) {
  const counts = [];
  for (const p of PHASES.filter((x) => x.model)) {
    const raw = await db.jobberRaw.count({ where: { entity: p.key } });
    const inRyze = await delegate(p.model!).count({ where: { jobberId: { not: null } } });
    counts.push({ entity: p.key, label: p.label, jobber: stats[p.key]?.total ?? null, backedUp: raw, inRyzeOS: inRyze });
  }
  const rawInvoices = await db.jobberRaw.findMany({ where: { entity: "invoices" }, select: { jobberId: true, data: true } });
  const ours = new Map((await db.invoice.findMany({ where: { jobberId: { not: null } }, select: { jobberId: true, number: true, total: true, paid: true, balance: true } })).map((i) => [i.jobberId!, i]));
  const jt: number[] = [], jb: number[] = [], jp: number[] = [], mismatches: Any[] = [];
  for (const r of rawInvoices) {
    const x = r.data as Any, a = x.amounts ?? {};
    const total = Number(a.total ?? x.total ?? 0), balance = Number(a.invoiceBalance ?? x.balance ?? 0), paid = Number(a.paymentsTotal ?? x.paid ?? total - balance);
    jt.push(total); jb.push(balance); jp.push(paid);
    const o = ours.get(r.jobberId);
    const off = !o ? "missing in RyzeOS" : Math.abs(Number(o.total) - total) > 0.01 ? "total differs" : Math.abs(Number(o.balance) - balance) > 0.01 ? "balance differs" : null;
    if (off && mismatches.length < 50) mismatches.push({ number: x.invoiceNumber, jobber: { total, balance }, ryzeos: o ? { total: Number(o.total), balance: Number(o.balance) } : null, problem: off });
  }
  const ourInv = [...ours.values()].filter((o) => rawInvoices.some((r) => r.jobberId === o.jobberId));
  const rawPayments = await db.jobberRaw.findMany({ where: { entity: "payments" }, select: { data: true } });
  const ourPayments = await db.payment.aggregate({ where: { jobberId: { not: null } }, _sum: { amount: true }, _count: true });
  const signed = (p: Any) => (/refund|reversal|chargeback/i.test(String(p.adjustmentType ?? "")) ? -1 : 1) * Math.abs(Number(p.amount ?? 0));
  const rawQuotes = await db.jobberRaw.findMany({ where: { entity: "quotes" }, select: { data: true } });
  const unapplied = sum(rawQuotes.map((q) => Number((q.data as Any).depositAmountUnallocated ?? 0)));
  const now = new Date();
  const upcomingVisits = await db.visit.count({ where: { jobberId: { not: null }, startAt: { gt: now }, completedAt: null } });
  const files = await db.jobberFile.groupBy({ by: ["status"], _count: true });
  return {
    at: now.toISOString(), counts,
    invoices: { jobber: { count: rawInvoices.length, total: sum(jt), balance: sum(jb), paid: sum(jp) },
      ryzeos: { count: ourInv.length, total: sum(ourInv.map((o) => Number(o.total))), balance: sum(ourInv.map((o) => Number(o.balance))), paid: sum(ourInv.map((o) => Number(o.paid))) }, mismatches },
    payments: { jobber: { count: rawPayments.length, total: sum(rawPayments.map((p) => signed(p.data as Any))) }, ryzeos: { count: ourPayments._count, total: Number(ourPayments._sum.amount ?? 0) } },
    unappliedDeposits: unapplied, upcomingVisits,
    files: Object.fromEntries(files.map((f) => [f.status, f._count])),
  };
}

// ───────────── Undo (rollback) ─────────────

/** Undo is offered for the newest run that changed anything, so older undo data never overwrites newer changes. */
export async function undoableRunId() {
  const last = await db.jobberRun.findFirst({ where: { mode: { not: "dry_run" }, status: { notIn: ["rolled_back"] } }, orderBy: { startedAt: "desc" }, select: { id: true, status: true } });
  return last && !ACTIVE.includes(last.status) ? last.id : null;
}

export async function startRollback(runId: string) {
  if (await activeRun()) throw new Error("Wait for the current run to finish or cancel it first.");
  if ((await undoableRunId()) !== runId) throw new Error("Only the most recent run can be undone.");
  const run = await db.jobberRun.findUniqueOrThrow({ where: { id: runId } });
  await db.jobberRun.update({ where: { id: runId }, data: { status: "rolling_back", cursor: { ...(run.cursor as Cursor), rollback: true }, error: null, lastStepAt: new Date() } });
}

/** Undoes changes newest first: deletes rows the run created, puts back old values of rows it updated. True when finished. */
async function rollbackStep(run: RunRow, deadline: number) {
  for (;;) {
    if (Date.now() > deadline - 1500) return false;
    const items = await db.jobberRunItem.findMany({ where: { runId: run.id, action: { in: ["created", "updated"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50 });
    if (!items.length) break;
    for (const it of items) {
      let outcome = it.action === "created" ? "undone_create" : "undone_update", error: string | null = null;
      try {
        if (it.model && it.rowId) {
          if (it.action === "created") {
            if (it.model === "jobberFile") { const f = await db.jobberFile.findUnique({ where: { id: it.rowId } }); if (f) await deleteFile(f); }
            if (it.model === "jobPhoto") await deleteParts(it.rowId);
            if (it.model === "quote") await db.quoteOption.deleteMany({ where: { quoteId: it.rowId, lineItems: { none: {} } } });
            await delegate(it.model).delete({ where: { id: it.rowId } });
          } else if (it.before) {
            const jsonFields = JSON_FIELDS.get(it.model) ?? new Set<string>();
            const data = Object.fromEntries(Object.entries(it.before as Any).map(([k, v]) => [k, v === null && jsonFields.has(k) ? Prisma.DbNull : v]));
            await delegate(it.model).update({ where: { id: it.rowId }, data });
          }
        }
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") outcome = "undone_missing";
        else { outcome = "kept"; error = `Kept: ${errText(e)}`; }
      }
      await db.jobberRunItem.update({ where: { id: it.id }, data: { action: outcome, error } });
    }
  }
  // Re-map everything on the next run.
  await db.jobberRaw.updateMany({ where: { mappedHash: { not: null } }, data: { mappedHash: null } });
  return true;
}

// ───────────── For the dashboard ─────────────

export async function pauseRun(id: string) { await db.jobberRun.updateMany({ where: { id, status: "running" }, data: { status: "paused" } }); }
export async function resumeRun(id: string) {
  if (await activeRun()) throw new Error("Another run is active.");
  const run = await db.jobberRun.findUniqueOrThrow({ where: { id } });
  await db.jobberRun.update({ where: { id }, data: { status: (run.cursor as Cursor).rollback ? "rolling_back" : "running", error: null, lockedUntil: null, lastStepAt: new Date(), cursor: { ...(run.cursor as Cursor), failures: 0 } } });
}
const skipKey = (runId: string) => `jobber.skip.${runId}`;
/** Skip the rest of the step the run is on (Clients, Properties…). Takes effect at the start of the next short step. */
export async function requestSkip(id: string, phase: number) {
  const run = await db.jobberRun.findUniqueOrThrow({ where: { id } });
  const p = PHASES[phase];
  if (!ACTIVE.includes(run.status) || (run.cursor as Cursor).phase !== phase || !p || p.kind === "files" || p.kind === "reconcile") throw new Error("That step can't be skipped now.");
  await db.setting.upsert({ where: { key: skipKey(id) }, update: { value: { phase } }, create: { key: skipKey(id), value: { phase } } });
}
export async function cancelRun(id: string) { await db.jobberRun.updateMany({ where: { id, status: { in: ["running", "paused"] } }, data: { status: "cancelled", finishedAt: new Date() } }); }

export function progressOf(run: { cursor: unknown; status: string }) {
  const c = run.cursor as Cursor;
  if (run.status === "done") return 1;
  return Math.min(0.99, (c.phase ?? 0) / PHASES.length);
}

export const phaseList = () => PHASES.map((p) => ({ key: p.key, label: p.label }));

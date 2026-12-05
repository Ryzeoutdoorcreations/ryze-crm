import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { Directions } from "@/components/directions";
import { PhotoBoard } from "@/components/photos/photo-board";
import { customerPhotoAccess, customerPhotos } from "@/lib/photos";
import { PERGOLA_STAGES, address, canSeePergola, customerSite, managesPergolas, pergolaChoices, pergolaDesignFor, pergolaWorkOrder, stageInfo } from "@/lib/pergola";
import { designPalette } from "@/lib/pergola-design";
import { PergolaShowcase } from "@/components/pergola/pergola-showcase";
import { PergolaBuildSheet } from "@/components/pergola/pergola-build-sheet";
import { PO_STATUS, PO_STYLE } from "@/lib/purchasing";
import { assignInstallerAction, rebuildPergolaPoAction, saveDatesAction, saveNotesAction, setStageAction } from "../actions";
import { PROPERTY_ORDER } from "@/lib/properties";

const TZ = "America/Phoenix";
/** For <input type="datetime-local"> / <input type="date">, in Arizona time. */
const localDT = (d: Date | null) => d ? d.toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16).replace(" ", "T") : "";
const localD = (d: Date | null) => d ? d.toLocaleDateString("en-CA", { timeZone: TZ }) : "";
const long = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const longDay = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
const card = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
const input = "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base";

/** One pergola install: what the installer needs (client, address, dates, work order, photos) and nothing with money. */
export default async function PergolaInstallPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireAccess("pergola");
  const { perms } = session;
  const { id } = await params;
  const sp = await searchParams;
  if (!(await canSeePergola(session, id))) notFound();
  const i = await db.pergolaInstall.findUnique({ where: { id }, select: {
    id: true, number: true, stage: true, stageEnteredAt: true, siteVisitAt: true, installAt: true, completedAt: true, items: true, notes: true,
    contractId: true, jobId: true, installerId: true, createdAt: true,
    installer: { select: { name: true } },
    job: { select: { id: true, number: true } },
    contract: { select: { id: true, number: true, signedAt: true } },
    customer: { select: { id: true, displayName: true, phone: true, billingStreet1: true, billingStreet2: true, billingCity: true, billingState: true, billingZip: true,
      properties: { take: 1, orderBy: PROPERTY_ORDER, select: { street1: true, street2: true, city: true, state: true, zip: true } } } },
  } });
  if (!i) notFound();
  const manager = managesPergolas(perms);
  const canEdit = can(perms, "pergola", "edit") && i.stage !== "cancelled";
  const [work, design, choices, photoAccess, photos, pos, people] = await Promise.all([
    pergolaWorkOrder(i.contractId), pergolaDesignFor(i.contractId), pergolaChoices(),
    customerPhotoAccess(session, i.customer.id),
    customerPhotos(session, i.customer.id),
    manager && can(perms, "purchasing") ? db.purchaseOrder.findMany({ where: { pergolaInstallId: id }, orderBy: { number: "asc" },
      select: { id: true, number: true, status: true, vendor: { select: { name: true } }, lines: { select: { id: true } } } }) : [],
    manager ? db.user.findMany({ where: { active: true, deletedAt: null, OR: [{ role: { key: "pergola_installer" } }, { id: i.installerId ?? "" }] }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  const site = address(customerSite(i.customer));
  const at = PERGOLA_STAGES.findIndex((s) => s.key === i.stage);
  const nextStage = at >= 0 ? PERGOLA_STAGES[at + 1] : undefined;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/pergolas" className="text-sm text-violet-700 hover:underline">← Pergola installs</Link>
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="min-w-0 text-2xl font-bold text-slate-900">{i.customer.displayName}</h1>
          <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: stageInfo(i.stage)?.color ?? "#64748b" }}>
            {stageInfo(i.stage)?.name ?? (i.stage === "cancelled" ? "Cancelled" : i.stage)}</span>
        </div>
        <p className="text-sm text-slate-500">Pergola install #{i.number}{i.installer ? ` · ${i.installer.name}` : manager ? " · No installer yet" : ""}</p>
      </header>
      {sp.ok && <p className="rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      {i.stage === "cancelled" && <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">This install was cancelled because its contract was voided.</p>}

      {/* Contact the client */}
      <section className={`${card} space-y-3`}>
        {site && <Directions address={site} className="block w-full text-left text-violet-700">📍 {site}</Directions>}
        {i.customer.phone && (
          <a href={`tel:${i.customer.phone.replace(/[^\d+]/g, "")}`} className="flex items-center justify-center gap-2 rounded-xl bg-violet-700 py-3 text-base font-semibold text-white active:bg-violet-800">
            📞 Call {i.customer.displayName.split(/\s+/)[0]} · {i.customer.phone}</a>
        )}
        {!i.customer.phone && <p className="text-sm text-slate-500">No phone number on file. Ask the office.</p>}
      </section>

      {/* Stages */}
      <section className={`${card} space-y-3`}>
        <h2 className="font-semibold text-slate-900">Stage</h2>
        <ol className="space-y-1.5">
          {PERGOLA_STAGES.map((s, n) => {
            const done = at > n || i.stage === "completed", now = s.key === i.stage;
            return (
              <li key={s.key} className={`flex items-center gap-3 rounded-lg px-3 py-2 ${now ? "bg-violet-50 ring-1 ring-violet-200" : ""}`}>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${done ? "bg-green-600 text-white" : now ? "text-white" : "bg-slate-100 text-slate-500"}`}
                  style={now && !done ? { background: s.color } : undefined}>{done ? "✓" : n + 1}</span>
                <span className="min-w-0">
                  <span className={`block text-sm ${now ? "font-semibold text-slate-900" : "text-slate-700"}`}>{s.name}</span>
                  {now && <span className="block text-xs text-slate-500">{s.hint}</span>}
                </span>
              </li>
            );
          })}
        </ol>
        {canEdit && nextStage && (
          <form action={setStageAction}>
            <input type="hidden" name="id" value={i.id} /><input type="hidden" name="stage" value={nextStage.key} />
            <button className="w-full rounded-xl bg-violet-700 py-3 text-base font-semibold text-white active:bg-violet-800">
              {nextStage.key === "completed" ? "✓ Mark install completed" : `Move to: ${nextStage.name}`}</button>
          </form>
        )}
        {canEdit && (
          <details className="text-sm">
            <summary className="cursor-pointer text-slate-500">Move to another stage</summary>
            <form action={setStageAction} className="mt-2 flex gap-2">
              <input type="hidden" name="id" value={i.id} />
              <select name="stage" defaultValue={i.stage} className={input}>
                {PERGOLA_STAGES.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
              </select>
              <button className="shrink-0 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700">Move</button>
            </form>
          </details>
        )}
      </section>

      {/* Dates */}
      <section className={`${card} space-y-3`}>
        <h2 className="font-semibold text-slate-900">Dates</h2>
        {canEdit ? (
          <form action={saveDatesAction} className="space-y-3">
            <input type="hidden" name="id" value={i.id} />
            <label className="block space-y-1"><span className="text-sm font-medium text-slate-700">Site visit (day and time)</span>
              <input type="datetime-local" name="siteVisit" defaultValue={localDT(i.siteVisitAt)} className={input} /></label>
            <label className="block space-y-1"><span className="text-sm font-medium text-slate-700">Install date</span>
              <input type="date" name="install" defaultValue={localD(i.installAt)} className={input} /></label>
            <p className="text-xs text-slate-500">Saving a site visit moves this to Site visit scheduled; saving an install date moves it to Install date scheduled.</p>
            <button className="w-full rounded-xl border border-violet-300 bg-violet-50 py-3 text-base font-semibold text-violet-800 active:bg-violet-100">Save dates</button>
          </form>
        ) : (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">Site visit</dt><dd className="font-medium text-slate-900">{i.siteVisitAt ? long(i.siteVisitAt) : "Not booked"}</dd></div>
            <div><dt className="text-slate-500">Install</dt><dd className="font-medium text-slate-900">{i.installAt ? longDay(i.installAt) : "Not booked"}</dd></div>
          </dl>
        )}
        {i.completedAt && <p className="text-sm text-green-700">Completed {longDay(i.completedAt)}</p>}
      </section>

      {/* The rep's 3D design: sizes, colors, top, fans/lights and where they go (one section per pergola, David 2026-12-05) */}
      {design?.all.map((p, n) => (
        <section key={`d${n}`} className={`${card} space-y-3`}>
          <h2 className="font-semibold text-slate-900">Pergola{design.all.length > 1 ? ` ${n + 1}` : ""} design</h2>
          <PergolaShowcase design={p.design} palette={designPalette(p.design, choices)} forInstaller
            imageUrl={p.imageId ? `/pergolas/${i.id}/design-image?v=${p.imageAt}${n ? `&n=${n + 1}` : ""}` : null} />
        </section>))}

      {/* Installer plan (David 2026-12-03): every measurement and pick, to scale, to save or print */}
      {design?.all.map((p, n) => (
        <section key={`p${n}`} className={`${card} space-y-2`}>
          <h2 className="font-semibold text-slate-900">📐 Installer plan{design.all.length > 1 ? `, pergola ${n + 1}` : ""}</h2>
          <PergolaBuildSheet design={p.design} palette={designPalette(p.design, choices)} title={`Pergola install #${i.number}${design.all.length > 1 ? ` · pergola ${n + 1}` : ""}`} />
        </section>))}

      {/* Work order: pergola lines only, no prices */}
      <section className={`${card} space-y-2`}>
        <h2 className="font-semibold text-slate-900">Work order</h2>
        {work.length ? (
          <ul className="divide-y divide-slate-100">{work.map((l) => (
            <li key={l.id} className="py-2 text-sm">
              <p><span className="font-semibold">{l.quantity.toLocaleString()} {l.unit}</span> · {l.name}</p>
              {l.description && <p className="whitespace-pre-wrap text-slate-500">{l.description}</p>}
              {l.picks.map((p) => <p key={p} className="font-medium text-violet-800">{p}</p>)}
            </li>))}</ul>
        ) : <p className="text-sm text-slate-600">{i.items.join(", ") || "No pergola lines found on the contract."}</p>}
      </section>

      {/* Photos */}
      {photoAccess && (
        <section className={`${card} space-y-2`}>
          <h2 className="font-semibold text-slate-900">Photos <span className="text-sm font-normal text-slate-400">{photos.photos.length}</span></h2>
          <p className="text-xs text-slate-500">The rep&apos;s site survey photos and design, plus anything you add.</p>
          <PhotoBoard photos={photos.photos} requirements={photos.requirements} customerId={i.customer.id} jobId={i.jobId ?? undefined}
            access={photoAccess} tags={["site_survey", "before", "after", "issue"]} defaultTag={i.stage === "completed" || i.stage === "in_production" ? "after" : "site_survey"} />
        </section>
      )}

      {/* Notes */}
      <section className={`${card} space-y-2`}>
        <h2 className="font-semibold text-slate-900">Notes</h2>
        {canEdit ? (
          <form action={saveNotesAction} className="space-y-2">
            <input type="hidden" name="id" value={i.id} />
            <textarea name="notes" rows={4} defaultValue={i.notes ?? ""} placeholder="Measurements, gate code, what the client asked for…" className={input} />
            <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">Save notes</button>
          </form>
        ) : <p className="whitespace-pre-wrap text-sm text-slate-700">{i.notes || "No notes."}</p>}
      </section>

      {/* Office only */}
      {manager && (
        <section className={`${card} space-y-3`}>
          <h2 className="font-semibold text-slate-900">Office</h2>
          <form action={assignInstallerAction} className="flex gap-2">
            <input type="hidden" name="id" value={i.id} />
            <select name="installerId" defaultValue={i.installerId ?? ""} aria-label="Installer" className={input}>
              <option value="">No installer yet (every pergola installer sees it)</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button className="shrink-0 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700">Assign</button>
          </form>
          {!people.length && <p className="text-xs text-slate-500">No one has the Pergola Installer role yet. Add them in Settings › Users.</p>}
          {can(perms, "purchasing") && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium text-slate-700">Pergola purchase order</h3>
              {pos.length ? (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">{pos.map((p) => (
                  <li key={p.id}><Link href={`/purchase-orders/${p.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 text-sm hover:bg-slate-50">
                    <span className="font-semibold text-slate-900">PO #{p.number}</span>
                    <span className={p.vendor ? "text-slate-700" : "font-medium text-red-700"}>{p.vendor?.name ?? "Pick a vendor"}</span>
                    <span className="text-slate-500">{p.lines.length} item{p.lines.length === 1 ? "" : "s"}</span>
                    <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${PO_STYLE[p.status]}`}>{PO_STATUS[p.status as keyof typeof PO_STATUS] ?? p.status}</span>
                  </Link></li>))}</ul>
              ) : <p className="text-sm text-slate-500">No purchase order yet.</p>}
              {can(perms, "purchasing", "create") && i.stage !== "cancelled" && pos.every((p) => p.status === "draft" || p.status === "cancelled") && (
                <form action={rebuildPergolaPoAction}><input type="hidden" name="id" value={i.id} />
                  <button className="text-sm text-violet-700 hover:underline">{pos.some((p) => p.status === "draft") ? "Redo the draft from the contract" : "Draft the PO from the contract"}</button></form>
              )}
            </div>
          )}
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Link href={`/customers/${i.customer.id}`} className="text-violet-700 hover:underline">Customer</Link>
            {i.contract && <Link href={`/contracts/${i.contract.id}`} className="text-violet-700 hover:underline">Contract #{i.contract.number}</Link>}
            {i.job && <Link href={`/jobs/${i.job.id}`} className="text-violet-700 hover:underline">Job #{i.job.number}</Link>}
          </p>
        </section>
      )}
    </div>
  );
}

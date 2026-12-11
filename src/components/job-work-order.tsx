import { db } from "@/lib/db";
import { rollSpec, rollsText } from "@/lib/site-drawing";
import { designLabel, READY } from "@/lib/photos";

const UNIT: Record<string, string> = { EACH: "ea", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr" };

/**
 * The work order on the job page, so the PM sees everything for the project in one place: the design and yard
 * photos, every product with its quantity, description, picture and chosen colors, and the crew's visit notes.
 * Same content the crew sees on My jobs (no prices).
 */
export async function JobWorkOrder({ jobId, quoteId, visitNotes, changeOrders = [], jobberInstructions, fromJobber = false }: { jobId: string; quoteId: string | null; visitNotes: { id: string; when: string; text: string }[];
  /** Jobber's own job instructions (its work order notes), for jobs brought over from Jobber */
  jobberInstructions?: string | null;
  /** Imported from Jobber: an empty list means its line items haven't been pulled yet */
  fromJobber?: boolean;
  /** Signed change orders added to the job: listed after the original items, marked so nobody misses them. */
  changeOrders?: { id: string; number: number; title: string; doneAt: Date | null; lines: { id: string; name: string; description: string | null; quantity: unknown; unit: string; product: { id: string; imageMime: string | null } | null }[] }[] }) {
  const q = quoteId ? await db.quote.findUnique({ where: { id: quoteId }, select: {
    approvedOptionId: true, workDescription: true,
    options: { select: { id: true, name: true, selected: true, lineItems: { where: { isOptional: false }, orderBy: { order: "asc" }, select: {
      id: true, name: true, description: true, quantity: true, unit: true, qtyNote: true, section: true, productId: true, turfRolls: true,
      product: { select: { id: true, imageMime: true, drawing: true } },
      selections: { select: { id: true, group: { select: { name: true } }, option: { select: { name: true, imageMime: true, id: true } } } } } } } },
    images: { select: { id: true, optionId: true, lineItemId: true, source: true }, orderBy: { createdAt: "asc" } },
  } }) : null;
  const option = q?.options.find((o) => o.id === q.approvedOptionId) ?? q?.options.find((o) => o.selected) ?? q?.options[0];
  const img = (id: string) => `/jobs/${jobId}/image/${id}`;
  const lineImg = new Map((q?.images ?? []).filter((i) => i.lineItemId).map((i) => [i.lineItemId!, i.id]));
  // Designs first (site drawing, 3D designs): they come over from the signed quote by themselves (David, 2026-12-05).
  const photos = (q?.images ?? []).filter((i) => !i.lineItemId && !i.source?.startsWith("arcsitepdf:") && (!i.optionId || i.optionId === option?.id))
    .sort((a, b) => Number(!designLabel(a.source)) - Number(!designLabel(b.source)));
  // No design on the quote (like Jobber jobs): show the design screenshot uploaded when the install was booked.
  const uploaded = photos.some((p) => designLabel(p.source)) ? [] : await db.jobPhoto.findMany({
    where: { customer: { jobs: { some: { id: jobId } } }, requirement: { name: { contains: "design", mode: "insensitive" } }, ...READY },
    select: { id: true }, orderBy: { createdAt: "desc" }, take: 3 });
  // Jobber jobs: Jobber's own job line items when the linked quote has none (or there's no quote). No prices on the work order.
  const jobberLines = !option?.lineItems.length ? await db.jobLineItem.findMany({ where: { jobId }, orderBy: { order: "asc" }, select: { id: true, name: true, description: true, quantity: true } }) : [];
  const sections = new Map<string, NonNullable<typeof option>["lineItems"]>();
  for (const l of option?.lineItems ?? []) sections.set(l.section || "", [...(sections.get(l.section || "") ?? []), l]);

  return (
    <section id="work-order" className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 scroll-mt-20">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="font-semibold text-slate-900">Work order</h2>
        {option && option.lineItems.length > 0 && <span className="text-sm text-slate-500">{option.name} · {option.lineItems.length} item{option.lineItems.length === 1 ? "" : "s"}</span>}
        {jobberLines.length > 0 && <span className="text-sm text-slate-500">From Jobber · {jobberLines.length} item{jobberLines.length === 1 ? "" : "s"}</span>}
        {changeOrders.length > 0 && <a href="#work-order-changes" className="text-sm font-semibold text-orange-700">+ {changeOrders.length} change order{changeOrders.length === 1 ? "" : "s"}</a>}
      </div>
      {q?.workDescription && (
        <div className="rounded-lg border border-violet-200 bg-violet-50 p-3" data-testid="work-description">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-violet-800">📝 Description of work (from the rep)</h3>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{q.workDescription}</p>
        </div>
      )}
      {jobberInstructions && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3" data-testid="jobber-instructions">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">📋 Job instructions (from Jobber)</h3>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{jobberInstructions}</p>
        </div>
      )}
      {visitNotes.length > 0 && (
        <div className="space-y-1">{visitNotes.map((v) => (
          <p key={v.id} className="text-sm whitespace-pre-wrap rounded-md bg-amber-50 border border-amber-200 p-2 text-amber-900"><b className="font-medium">{v.when}:</b> {v.text}</p>))}</div>
      )}
      {photos.length + uploaded.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">{uploaded.map((p) => (
          <a key={p.id} href={`/api/job-photos/${p.id}`} target="_blank" rel="noreferrer" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/job-photos/${p.id}?thumb=1`} alt="Design" loading="lazy" className="h-40 w-auto max-w-[18rem] rounded-lg border border-slate-200 object-cover" />
            <span className="mt-0.5 block text-xs text-slate-500">Design screenshot</span>
          </a>))}{photos.map((p) => (
          <a key={p.id} href={img(p.id)} target="_blank" rel="noreferrer" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img(p.id)} alt={designLabel(p.source) ?? (p.source === "yard" ? "Yard photo" : "Photo")} loading="lazy" className="h-40 w-auto max-w-[18rem] rounded-lg border border-slate-200 object-cover" />
            <span className="mt-0.5 block text-xs text-slate-500">{designLabel(p.source) ?? (p.source === "yard" ? "Yard photo" : "Photo")}</span>
          </a>))}</div>
      )}
      {jobberLines.length > 0 ? (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100" data-testid="jobber-work-lines">{jobberLines.map((l) => (
          <li key={l.id} className="p-3 text-sm">
            <p><span className="font-semibold text-slate-900">{Number(l.quantity).toLocaleString()}</span> · {l.name}</p>
            {l.description && <p className="whitespace-pre-wrap text-slate-500">{l.description}</p>}
          </li>))}</ul>
      ) : fromJobber && !option?.lineItems.length ? (
        <p className="text-sm text-slate-500">This job came from Jobber&apos;s export file, which only has totals. Run <a href="/settings/jobber" className="font-medium text-violet-700 underline">Settings › Jobber migration</a> to bring in its line items.</p>
      ) : !option ? <p className="text-sm text-slate-500">No quote is linked to this job, so there&apos;s no product list.</p> : !option.lineItems.length ? (
        <p className="text-sm text-slate-500">No line items yet.</p>
      ) : (
        [...sections].map(([name, lines]) => (
          <div key={name} className="space-y-2">
            {name && <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{name}</h3>}
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">{lines.map((l) => {
              const pic = lineImg.get(l.id) ? img(lineImg.get(l.id)!) : l.product?.imageMime ? `/settings/price-book/photo/${l.product.id}` : null;
              const qty = l.qtyNote && Number(l.quantity) === 1 ? l.qtyNote : `${Number(l.quantity).toLocaleString()} ${UNIT[l.unit] ?? l.unit.toLowerCase()}`;
              return (
                <li key={l.id} className="flex gap-3 p-3 text-sm">
                  {pic ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pic} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-md border border-slate-200 object-cover" />
                  ) : <div className="h-16 w-16 shrink-0 rounded-md bg-slate-100" />}
                  <div className="min-w-0 flex-1">
                    <p><span className="font-semibold text-slate-900">{qty}</span> · {l.name}</p>
                    {l.turfRolls.length > 0 && <p className="font-medium text-emerald-800">🧵 {rollsText(l.turfRolls, rollSpec({ name: l.name, unit: "SQFT", drawing: l.product?.drawing ?? null }).w)}. Every roll runs the same way (blade direction).</p>}
                    {l.description && <p className="text-slate-500 whitespace-pre-wrap">{l.description}</p>}
                    {l.selections.map((s) => <p key={s.id} className="font-medium text-violet-800">{s.group.name}: {s.option?.name ?? "not chosen yet"}</p>)}
                  </div>
                </li>);
            })}</ul>
          </div>
        ))
      )}
      {changeOrders.map((co, i) => (
        <div key={co.id} id={i === 0 ? "work-order-changes" : undefined} className="space-y-2 rounded-lg border-2 border-orange-300 bg-orange-50/60 p-3 scroll-mt-20">
          <h3 className="text-sm font-bold text-orange-900">📝 Change order #{co.number}{co.title && co.title !== "Change order" ? ` · ${co.title}` : ""} <span className="font-normal text-orange-800">{co.doneAt ? "· done ✅" : "· added after signing"}</span></h3>
          <ul className="divide-y divide-orange-100 rounded-lg border border-orange-100 bg-white">{co.lines.map((l) => (
            <li key={l.id} className="flex gap-3 p-3 text-sm">
              {l.product?.imageMime ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/settings/price-book/photo/${l.product.id}`} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-md border border-slate-200 object-cover" />
              ) : <div className="h-16 w-16 shrink-0 rounded-md bg-slate-100" />}
              <div className="min-w-0 flex-1">
                <p><span className="font-semibold text-slate-900">{Number(l.quantity).toLocaleString()} {UNIT[l.unit] ?? l.unit.toLowerCase()}</span> · {l.name}</p>
                {l.description && <p className="whitespace-pre-wrap text-slate-500">{l.description}</p>}
              </div>
            </li>))}</ul>
        </div>
      ))}
    </section>
  );
}

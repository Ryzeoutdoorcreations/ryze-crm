/** "What happens next": the steps from Settings ("proposal.timeline"), one per line as "Step | timing | details". */
export function parseTimeline(text: string) {
  return text.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter(([t]) => t).map(([title, when, details]) => ({ title, when: when || null, details: details || null }));
}

export function NextSteps({ text, heading = "What happens next", done = 0 }: { text: string; heading?: string; done?: number }) {
  const steps = parseTimeline(text);
  if (!steps.length) return null;
  return (
    <section className="rounded-3xl bg-white p-5 sm:p-7">
      <h2 className="text-2xl font-semibold text-slate-900">{heading}</h2>
      <ol className="mt-5 grid gap-0 sm:grid-flow-col sm:auto-cols-fr">
        {steps.map((s, i) => (
          <li key={i} className="relative flex gap-4 pb-6 sm:flex-col sm:gap-3 sm:pb-0 sm:pr-4">
            {i < steps.length - 1 && <span className="absolute left-[15px] top-8 h-full w-0.5 bg-slate-200 sm:left-8 sm:top-[15px] sm:h-0.5 sm:w-full" />}
            <span className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold ${i < done ? "bg-green-600 text-white" : i === done ? "bg-[var(--brand,#6d28d9)] text-white" : "bg-slate-100 text-slate-600"}`}>{i < done ? "✓" : i + 1}</span>
            <div>
              <p className="font-medium text-slate-900">{s.title}</p>
              {s.when && <p className="text-sm font-medium text-[var(--brand,#6d28d9)]">{s.when}</p>}
              {s.details && <p className="mt-0.5 text-sm text-slate-600">{s.details}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

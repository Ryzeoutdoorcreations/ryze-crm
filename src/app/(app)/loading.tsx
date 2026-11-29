/** Shown the instant a screen is tapped, while its data loads, so taps never feel ignored. */
export default function Loading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-56 rounded-lg bg-slate-200" />
      <div className="h-4 w-80 max-w-full rounded bg-slate-200" />
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-10 rounded-lg bg-slate-100" />)}
      </div>
    </div>
  );
}

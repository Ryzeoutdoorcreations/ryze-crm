/** Crew check-ins, newest first, each with its photos. */
export function CheckInList({ checkIns, photos }: { checkIns: { id: string; note: string; when: string; by: string }[]; photos: { id: string; checkInId: string | null }[] }) {
  if (!checkIns.length) return <p className="text-sm text-slate-500">No check-ins yet.</p>;
  return (
    <ul className="space-y-3">
      {checkIns.map((c) => {
        const pics = photos.filter((p) => p.checkInId === c.id);
        return (
          <li key={c.id} className="text-sm border-l-2 border-violet-300 pl-3">
            <p className="text-xs text-slate-500"><b className="font-medium text-slate-700">{c.by}</b> · {c.when}</p>
            <p className="whitespace-pre-wrap text-slate-800">{c.note}</p>
            {pics.length > 0 && <div className="mt-1.5 flex gap-1.5 overflow-x-auto">{pics.map((p) => (
              <a key={p.id} href={`/api/job-photos/${p.id}`} target="_blank" rel="noreferrer" className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/job-photos/${p.id}?thumb=1`} alt="Check-in photo" loading="lazy" className="h-20 w-20 rounded-md object-cover bg-slate-100" /></a>))}</div>}
          </li>
        );
      })}
    </ul>
  );
}

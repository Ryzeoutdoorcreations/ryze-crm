"use client";

/** The 🗑 button and its .confirm-pop sheet. Closes itself when its form is sent, so it isn't still open when the page comes back. */
export function TrashPop({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="confirm-pop shrink-0" onSubmit={(e) => { e.currentTarget.open = false; }}>
      <summary aria-label={label} title={label}
        className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 active:bg-red-50 active:text-red-600">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
      </summary>
      {children}
    </details>
  );
}

/**
 * Reps offered when picking who runs an appointment: Sales Reps only (David, 2026-12-05), plus whoever is on it
 * now (`keepId`) so the picker still shows them, plus the signed-in Owner first as "Name (me)" for the leads they run
 * themselves (David, 2026-12-23). Safe to import from client components.
 */
export const pickableReps = <R extends { id: string; name: string; sales?: boolean; me?: boolean }>(reps: R[], keepId?: string | null): R[] => [
  ...reps.filter((r) => r.me).map((r) => ({ ...r, name: `${r.name} (me)` })),
  ...reps.filter((r) => !r.me && (r.sales !== false || r.id === keepId)),
];

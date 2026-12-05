/**
 * Reps offered when picking who runs an appointment: Sales Reps only (David, 2026-12-05), plus whoever is on it
 * now (`keepId`) so the picker still shows them. Safe to import from client components.
 */
export const pickableReps = <R extends { id: string; sales?: boolean }>(reps: R[], keepId?: string | null) =>
  reps.filter((r) => r.sales !== false || r.id === keepId);

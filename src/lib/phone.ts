/** A US phone number in +1XXXXXXXXXX form, or null if it isn't one. */
export function e164(raw: string | null | undefined) {
  const d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith("1")) return `+${d}`;
  return raw?.trim().startsWith("+") && d.length > 10 ? `+${d}` : null;
}

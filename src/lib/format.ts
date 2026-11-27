export const usd = (n: number | string | { toString(): string } | null | undefined, digits = 0) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits }).format(Number(n ?? 0));

export const date = (d?: Date | string | null) =>
  d ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Phoenix" }).format(new Date(d)) : "—";

export const daysSince = (d: Date) => Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);

export const phone = (p?: string | null) => {
  const n = (p ?? "").replace(/\D/g, "").slice(-10);
  return n.length === 10 ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}` : p ?? "";
};

/** Arizona calendar days as YYYY-MM-DD (always UTC-7, no daylight saving). No database here. */
export const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
export const azMidnight = (day: string) => new Date(`${day}T00:00:00-07:00`);
export const addDays = (day: string, n: number) => ymd(new Date(azMidnight(day).getTime() + n * 86_400_000 + 12 * 3_600_000));

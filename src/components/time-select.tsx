/** Appointment time picker: every half hour, 7:00 AM to 8:00 PM (a plain list, so it works the same on iPhone, iPad and computer). */
const SLOTS = Array.from({ length: 27 }, (_, i) => { const m = 7 * 60 + i * 30; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; });
const label = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

export function TimeSelect({ name, defaultValue, required, className }: { name: string; defaultValue?: string; required?: boolean; className?: string }) {
  // An existing appointment at an odd time (e.g. 10:15) keeps its time in the list.
  const slots = defaultValue && !SLOTS.includes(defaultValue) ? [...SLOTS, defaultValue].sort() : SLOTS;
  return (
    <select name={name} defaultValue={defaultValue ?? ""} required={required} className={className}>
      {!required && <option value="">Pick a time</option>}
      {slots.map((s) => <option key={s} value={s}>{label(s)}</option>)}
    </select>
  );
}

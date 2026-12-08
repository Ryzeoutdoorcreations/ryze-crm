/** Suggestions for whose a customer's 2nd phone number is. Pair with an <input list="phone2-labels">. */
export const PHONE_LABELS = ["Spouse", "Partner", "Work", "Home", "Son", "Daughter", "Parent", "Property manager"];

export function PhoneLabelList() {
  return <datalist id="phone2-labels">{PHONE_LABELS.map((l) => <option key={l} value={l} />)}</datalist>;
}

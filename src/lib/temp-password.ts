import { randomInt } from "node:crypto";

/** Easy to read out or type: no 0/O or 1/l/I. e.g. "Ryze-K7PM-93XQ". */
export function tempPassword() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const part = () => Array.from({ length: 4 }, () => chars[randomInt(chars.length)]).join("");
  return `Ryze-${part()}-${part()}`;
}

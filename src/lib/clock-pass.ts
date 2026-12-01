/** Passes for the app's locked-phone location pings: signed with AUTH_SECRET, good for one time entry only. */
import "server-only";
import { SignJWT, jwtVerify } from "jose";

const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET ?? "");
const AUD = "clock-ping";

export function clockPingPass(userId: string, entryId: string) {
  return new SignJWT({ entry: entryId }).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setAudience(AUD)
    .setIssuedAt().setExpirationTime("16h").sign(secret());
}

export async function readClockPingPass(token: string) {
  try {
    const { payload } = await jwtVerify(token, secret(), { audience: AUD });
    return typeof payload.sub === "string" && typeof payload.entry === "string" ? { userId: payload.sub, entryId: payload.entry } : null;
  } catch { return null; }
}

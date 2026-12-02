/** One way to send a text: HighLevel (GoHighLevel), which is what Ryze texts with. */
import { ghlReady, ghlSendText } from "./highlevel";

export const textingProvider = () => (ghlReady() ? "HighLevel" : null);
export const textingReady = () => textingProvider() !== null;

export async function sendText(to: string, text: string, name?: string) {
  if (!text.trim()) throw new Error("Type a message.");
  if (ghlReady()) return ghlSendText(to, text, name);
  throw new Error("Texting isn't connected yet. Add the HighLevel keys in Netlify (see Settings → Integrations).");
}

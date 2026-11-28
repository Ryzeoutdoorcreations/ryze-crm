/** One way to send a text: HighLevel when its keys are set (what Ryze texts with), otherwise RingCentral. */
import { ghlReady, ghlSendText } from "./highlevel";
import { rcReady, rcSendText } from "./ringcentral";

export const textingProvider = () => (ghlReady() ? "HighLevel" : rcReady() ? "RingCentral" : null);
export const textingReady = () => textingProvider() !== null;

export async function sendText(to: string, text: string, name?: string) {
  if (!text.trim()) throw new Error("Type a message.");
  if (ghlReady()) return ghlSendText(to, text, name);
  if (rcReady()) return rcSendText(to, text);
  throw new Error("Texting isn't connected yet. Add the HighLevel keys in Netlify (see Settings → Integrations).");
}

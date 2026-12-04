/** One way to send a text: HighLevel (GoHighLevel), which is what Ryze texts with. */
import { ghlKeysSet, ghlReady, ghlSendText } from "./highlevel";
import { switchedOffMessage } from "./integration-switch";

export const textingProvider = async () => ((await ghlReady()) ? "HighLevel" : null);
export const textingReady = async () => (await textingProvider()) !== null;

export async function sendText(to: string, text: string, name?: string) {
  if (!text.trim()) throw new Error("Type a message.");
  if (await ghlReady()) return ghlSendText(to, text, name);
  if (ghlKeysSet()) throw new Error(switchedOffMessage("highlevel"));
  throw new Error("Texting isn't connected yet. Add the HighLevel keys in Netlify (see Settings → Integrations).");
}

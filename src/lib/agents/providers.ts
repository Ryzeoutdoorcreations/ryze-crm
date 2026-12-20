import "server-only";
/**
 * The provider adapter: one shape for every AI company, so an agent can move between them by changing one setting.
 * Phase 2 ships two:
 *  - "mock": no AI at all. Builds the report from the facts with fixed wording. Free; used for previews and tests.
 *  - "anthropic": Claude through the SDK RyzeOS already uses for Onyx, with the key already in Netlify. The runner
 *    only reaches it for an agent that is switched on with a budget, and this build can't switch one on.
 * OpenAI, xAI Grok and Google Gemini join in phase 6 with the same shape.
 */
import Anthropic from "@anthropic-ai/sdk";
import { mockReport, type AgentDefault, type Fact, type Usage } from "./core";

export type ProviderRequest = { def: AgentDefault; model: string; system: string; user: string; facts: Fact[]; maxOutputTokens: number };
export type ProviderReply = { text: string; usage: Usage; model: string };
export type Provider = { id: string; mocked: boolean; complete(req: ProviderRequest): Promise<ProviderReply> };

export const mockProvider: Provider = {
  id: "mock", mocked: true,
  async complete(req) {
    return { text: JSON.stringify(mockReport(req.def, req.facts)), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, model: "mock" };
  },
};

export const anthropicProvider: Provider = {
  id: "anthropic", mocked: false,
  async complete(req) {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error("ANTHROPIC_API_KEY isn't set.");
    const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 120_000 });
    const msg = await client.messages.create({
      model: req.model,
      max_tokens: req.maxOutputTokens,
      output_config: { effort: "low" },
      // The instructions are the same every run for an agent, so they're cached.
      system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: req.user }],
    });
    if (msg.stop_reason === "refusal") throw new Error("The model declined to write this report.");
    const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const u = msg.usage;
    return { text, model: msg.model, usage: { input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 } };
  },
};

export const providerFor = (id: string): Provider => (id === "anthropic" ? anthropicProvider : mockProvider);

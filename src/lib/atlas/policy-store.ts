import "server-only";
/**
 * ATLAS policy versions (package §10 AtlasPolicyVersion), kept in the existing Setting table under "atlas.policy"
 * so Phase 1 needs no new table. Every save is a new numbered version; old versions are never edited; rolling back
 * saves a copy of an old version as a new one. Saves are Owner only (Command Center access) and audited.
 */
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { audit } from "../audit";
import { DEFAULT_POLICY, validatePolicy, withDefaults, type AtlasPolicy } from "./policy";

const KEY = "atlas.policy";
const MAX_VERSIONS = 50;

export type PolicyVersion = { version: number; policy: AtlasPolicy; by: string | null; byName: string | null; reason: string; at: string };
type Stored = { active: number; versions: PolicyVersion[] };

async function read(tx: Prisma.TransactionClient | typeof db = db): Promise<Stored> {
  const row = await tx.setting.findUnique({ where: { key: KEY } });
  const v = row?.value as Stored | undefined;
  return v && Array.isArray(v.versions) ? v : { active: 0, versions: [] };
}

/** The active policy and its version (0 = the approved defaults, never saved yet). */
export async function activePolicy(): Promise<{ version: number; policy: AtlasPolicy }> {
  const s = await read();
  const v = s.versions.find((x) => x.version === s.active);
  return v ? { version: v.version, policy: withDefaults(v.policy) } : { version: 0, policy: DEFAULT_POLICY };
}
export const policyHistory = async () => (await read()).versions.slice().reverse();

export type SaveResult = { ok: true; version: number } | { ok: false; errors: string[] };

/** Validate and save as the next version. `basedOn` guards against two people saving over each other (stale edit). */
export async function savePolicy(p: AtlasPolicy, reason: string, user: { id: string; name: string }, basedOn: number): Promise<SaveResult> {
  const policy = withDefaults(p);
  const errors = validatePolicy(policy);
  if (!reason.trim()) errors.push("Say why you're changing the policy.");
  if (errors.length) return { ok: false, errors };
  const res = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${KEY}))`;
    const s = await read(tx);
    if (s.active !== basedOn) return { ok: false as const, errors: [`Someone saved version ${s.active} while you were editing. Reload and try again.`] };
    const version = (s.versions.at(-1)?.version ?? 0) + 1;
    const next: Stored = { active: version, versions: [...s.versions, { version, policy, by: user.id, byName: user.name, reason: reason.trim().slice(0, 300), at: new Date().toISOString() }].slice(-MAX_VERSIONS) };
    await tx.setting.upsert({ where: { key: KEY }, update: { value: next as object }, create: { key: KEY, value: next as object } });
    return { ok: true as const, version };
  });
  if (res.ok) await audit(user.id, "atlas_policy", String(res.version), "save", { reason: reason.trim().slice(0, 300), basedOn });
  return res;
}

/** Make an old version active again by saving a copy of it as a new version (history is never rewritten). */
export async function rollbackPolicy(toVersion: number, user: { id: string; name: string }): Promise<SaveResult> {
  const s = await read();
  const old = toVersion === 0 ? { policy: DEFAULT_POLICY } : s.versions.find((v) => v.version === toVersion);
  if (!old) return { ok: false, errors: [`Version ${toVersion} isn't in the history.`] };
  return savePolicy(old.policy, `Roll back to version ${toVersion}${toVersion === 0 ? " (approved defaults)" : ""}`, user, s.active);
}

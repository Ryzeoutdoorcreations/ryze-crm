// Synthetic stand-in for Meta's Graph API with HOURLY insights (breakdowns=hourly_stats_aggregated_by_advertiser_time_zone).
// Test data only: made-up accounts and campaigns, no network. Used by tests/meta-ads.test.ts, tests/meta-hourly.test.ts
// and tests/integration/meta-ads-db.test.ts. Not a test file itself (no .test in the name).
//
// Shapes follow what David saw in Graph API Explorer (2026-12-18): one row per hour with the label
// "HH:00:00 - HH:59:59" in hourly_stats_aggregated_by_advertiser_time_zone; spend as a decimal string; a day with no
// spend comes back as an empty data list (no explicit $0 row) at both daily and hourly level.
import type { MetaGet, MetaRequest, MetaReply } from "../src/lib/meta-ads-core";

export type FakeCampaign = { id: string; name: string; objective?: string };
/** Cents a campaign spent in one hour of the ad account's clock (0 = no row). */
export type HourSpend = (day: string, hour: number, campaignId: string) => number;
export type FakeAccount = { id: string; name?: string; currency?: string; tz?: string | null };

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const dollars = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
export const label = (h: number) => `${String(h).padStart(2, "0")}:00:00 - ${String(h).padStart(2, "0")}:59:59`;
export const BREAKDOWN = "hourly_stats_aggregated_by_advertiser_time_zone";

export type Kind = "daily" | "account-hourly" | "campaign-hourly";
export const kindOf = (req: MetaRequest): Kind => req.params.level === "account" ? (req.params.breakdowns ? "account-hourly" : "daily") : "campaign-hourly";

export function hourlyGraph(o: {
  account?: FakeAccount;
  /** Other accounts the token can see (listed only; reading their insights fails the test). */
  others?: FakeAccount[];
  campaigns?: FakeCampaign[];
  spend?: HourSpend;
  /** Rows per page (default: everything on one page). */
  pageSize?: number;
  /** "explicit": days with no spend get a daily account row of "0.00" (default "omit": nothing, as David saw). */
  zeroDays?: "omit" | "explicit";
  /** Change the rows of one reply before paging (inject faults). */
  mutate?: (kind: Kind, rows: Record<string, unknown>[], req: MetaRequest) => Record<string, unknown>[];
  /** Answer a request yourself (return undefined to fall through). */
  override?: (req: MetaRequest) => MetaReply | undefined;
  /** Extra reply fields (version headers). */
  headers?: (req: MetaRequest) => Partial<MetaReply>;
  delayMs?: number;
}) {
  const acct: Required<FakeAccount> = { id: "1111111111", name: "Test Account A", currency: "USD", tz: "America/Los_Angeles", ...(o.account ?? {}) } as Required<FakeAccount>;
  const camps = o.campaigns ?? [{ id: "c1", name: "Turf leads", objective: "OUTCOME_LEADS" }];
  const spend: HourSpend = o.spend ?? ((_d, _h, c) => (c === camps[0].id ? 100 : 0));
  const calls: MetaRequest[] = [];
  const meta = (a: Required<FakeAccount> | FakeAccount) => ({ account_id: a.id, id: `act_${a.id}`, name: a.name ?? `Synthetic ${a.id}`, currency: a.currency ?? "USD", timezone_name: a.tz ?? undefined, account_status: 1 });
  const rowsFor = (req: MetaRequest): Record<string, unknown>[] => {
    const { since, until } = JSON.parse(req.params.time_range);
    const kind = kindOf(req), out: Record<string, unknown>[] = [];
    for (let d = since; d <= until; d = addDays(d, 1)) {
      if (kind === "daily") {
        let t = 0;
        for (let h = 0; h < 24; h++) for (const c of camps) t += spend(d, h, c.id);
        if (t > 0 || o.zeroDays === "explicit") out.push({ spend: dollars(t), date_start: d, date_stop: d, account_currency: "USD" });
        continue;
      }
      for (let h = 0; h < 24; h++) {
        if (kind === "account-hourly") {
          const t = camps.reduce((a, c) => a + spend(d, h, c.id), 0);
          if (t > 0) out.push({ spend: dollars(t), date_start: d, date_stop: d, account_currency: "USD", [BREAKDOWN]: label(h) });
        } else for (const c of camps) {
          const v = spend(d, h, c.id);
          if (v > 0) out.push({ campaign_id: c.id, campaign_name: c.name, objective: c.objective ?? "OUTCOME_LEADS", spend: dollars(v), impressions: String(v * 2), clicks: String(Math.floor(v / 50)), date_start: d, date_stop: d, account_currency: "USD", [BREAKDOWN]: label(h) });
        }
      }
    }
    return o.mutate ? o.mutate(kind, out, req) : out;
  };
  const answer = (req: MetaRequest): MetaReply => {
    const own = o.override?.(req);
    if (own) return own;
    if (req.path === "me/adaccounts") return { status: 200, body: { data: [meta(acct), ...(o.others ?? []).map(meta)] } };
    if (req.path === `act_${acct.id}`) return { status: 200, body: meta(acct) };
    if (req.path === `act_${acct.id}/insights`) {
      const all = rowsFor(req);
      const size = o.pageSize ?? Infinity;
      const page = req.params.after ? Number(req.params.after.replace(/^p/, "")) : 0;
      const data = all.slice(page * size, (page + 1) * size);
      const more = (page + 1) * size < all.length;
      return { status: 200, body: { data, paging: more ? { cursors: { after: `p${page + 1}` }, next: `https://graph.facebook.com/v27.0/act_${acct.id}/insights?after=p${page + 1}` } : { cursors: { after: "end" } } } };
    }
    return { status: 500, body: { error: { message: `unexpected read: ${req.path}`, code: 1 } } };
  };
  const get: MetaGet = async (req) => {
    calls.push(req);
    if (o.delayMs) await new Promise((r) => setTimeout(r, o.delayMs));
    return { ...answer(req), ...(o.headers?.(req) ?? {}) };
  };
  return { get, calls };
}

/** Sum of a campaign spend function over the ad account's hours that land on each Arizona day (expected totals). */
export function expectedByArizonaDay(from: string, to: string, tz: string, camps: string[], spend: HourSpend, place: (day: string, hour: number, tz: string) => string) {
  const out = new Map<string, number>();
  for (let d = addDays(from, -2); d <= addDays(to, 2); d = addDays(d, 1)) for (let h = 0; h < 24; h++) {
    const az = place(d, h, tz);
    if (az < from || az > to) continue;
    for (const c of camps) out.set(az, (out.get(az) ?? 0) + spend(d, h, c));
  }
  return out;
}

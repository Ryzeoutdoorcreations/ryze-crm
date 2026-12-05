import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";

/**
 * "Download a backup": every table as a spreadsheet (CSV) the Owner can save to their own computer or Drive.
 * Photos, signatures and other files (Bytes columns) are left out to keep downloads small; passwords and
 * secret keys are never included.
 */

const HIDDEN_FIELDS: Record<string, string[]> = {
  User: ["passwordHash"],
  PushSubscription: ["p256dh", "auth"],
};
/** Setting rows that hold secrets (Web Push private key). */
const SECRET_SETTINGS = ["push.vapid", "jobber.oauth", "datafeed.google"];

const FRIENDLY: Record<string, string> = {
  Customer: "Customers", Property: "Customer addresses", Opportunity: "Sales deals", Activity: "Activity & notes",
  Appointment: "Appointments", Quote: "Quotes", QuoteOption: "Quote options", QuoteLineItem: "Quote line items",
  Job: "Jobs", Invoice: "Invoices", Payment: "Payments", Contract: "Contracts", FinancingLoan: "GoodLeap loans",
  Product: "Price book", User: "Users (no passwords)", CrewMember: "Crews", Visit: "Visits", PurchaseOrder: "Purchase orders",
  PurchaseOrderLine: "Purchase order lines", Payout: "Commissions & sub pay", ServiceCall: "Service calls", Event: "Events",
  TimeEntry: "Event hours", Task: "Tasks", ChatMessage: "Team messages",
};
/** Shown first, in this order; the rest follow alphabetically. */
const MAIN = ["Customer", "Property", "Opportunity", "Appointment", "Quote", "QuoteOption", "QuoteLineItem", "Contract", "Job", "Invoice", "Payment", "FinancingLoan", "Product", "User", "CrewMember"];

type Model = (typeof Prisma.dmmf.datamodel.models)[number];

function models(): Model[] {
  return [...Prisma.dmmf.datamodel.models].sort((a, b) => {
    const ia = MAIN.indexOf(a.name), ib = MAIN.indexOf(b.name);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    return a.name.localeCompare(b.name);
  });
}

export function backupTables() {
  return models().map((m) => ({ name: m.name, label: FRIENDLY[m.name] ?? m.name.replace(/([a-z])([A-Z])/g, "$1 $2"), main: MAIN.includes(m.name) }));
}

function delegate(name: string) {
  return (db as unknown as Record<string, { findMany: (a: object) => Promise<Record<string, unknown>[]>; count: () => Promise<number> }>)[name[0].toLowerCase() + name.slice(1)];
}

export async function backupCounts() {
  const list = backupTables();
  const counts = await Promise.all(list.map((t) => delegate(t.name).count().catch(() => 0)));
  return list.map((t, i) => ({ ...t, rows: counts[i] }));
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  // Stop spreadsheet apps from running a cell as a formula.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Streams one table as CSV, 1,000 rows at a time, so big tables don't run the server out of memory. */
export function backupCsv(name: string): ReadableStream<Uint8Array> | null {
  const model = models().find((m) => m.name === name);
  if (!model) return null;
  const hidden = HIDDEN_FIELDS[name] ?? [];
  const cols = model.fields.filter((f) => f.kind !== "object" && f.type !== "Bytes" && !hidden.includes(f.name));
  const keyFields = model.fields.filter((f) => f.isId).map((f) => f.name);
  const pk = keyFields.length ? keyFields : (model.primaryKey?.fields ?? []);
  const orderBy = pk.map((f) => ({ [f]: "asc" }));
  const select = Object.fromEntries(cols.map((c) => [c.name, true]));
  const d = delegate(name);
  const enc = new TextEncoder();
  let skip = 0;
  let started = false;
  return new ReadableStream({
    async pull(ctrl) {
      if (!started) { started = true; ctrl.enqueue(enc.encode("﻿" + cols.map((c) => cell(c.name)).join(",") + "\n")); return; }
      const rows = await d.findMany({ select, skip, take: 1000, ...(orderBy.length ? { orderBy } : {}) });
      skip += rows.length;
      const out = rows.map((r) => {
        if (name === "Setting" && SECRET_SETTINGS.includes(String(r.key))) r = { ...r, value: "(hidden)" };
        return cols.map((c) => cell(r[c.name])).join(",");
      });
      if (out.length) ctrl.enqueue(enc.encode(out.join("\n") + "\n"));
      if (rows.length < 1000) ctrl.close();
    },
  });
}

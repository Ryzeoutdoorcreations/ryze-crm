// Local-database test: Add customer makes a customer and no lead (src/lib/customer-add.ts, David 2026-12-31).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/customer-add-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const tag = `Addtest${Date.now().toString(36).replace(/\d/g, (d) => "abcdefghij"[Number(d)])}`;
const phone = `480${String(Date.now()).slice(-7)}`;
const blank = { firstName: tag, lastName: "Smith", phone: "", phone2: "", phone2Label: "", email: "", street: "", city: "", zip: "", sourceId: "", notes: "" };
let db: typeof import("../../src/lib/db").db;

after(async () => {
  if (skip || !db) return;
  const customer = { displayName: { startsWith: tag } };
  await db.activity.deleteMany({ where: { customer } });
  await db.property.deleteMany({ where: { customer } });
  await db.customer.deleteMany({ where: customer });
  await db.$disconnect();
});

test("Add customer: no deal, matches are flagged, reps stay in their own lane", { skip }, async () => {
  ({ db } = await import("../../src/lib/db"));
  const { addCustomer } = await import("../../src/lib/customer-add");
  const { NOT_A_LEAD } = await import("../../src/lib/customer-status");
  const user = await db.user.findFirstOrThrow();
  const office = { user: { id: user.id, role: { ownRecordsOnly: false } } }, rep = { user: { id: user.id, role: { ownRecordsOnly: true } } };

  assert.ok("error" in await addCustomer({ ...blank, firstName: " ", lastName: "" }, office, false));
  assert.ok("error" in await addCustomer({ ...blank, phone: "480-555" }, office, false));

  const res = await addCustomer({ ...blank, phone: `+1 (480) ${phone.slice(3, 6)}-${phone.slice(6)}`, street: "1 Main St", city: "Mesa", zip: "85201", notes: "Gate code 12" }, office, false);
  assert.ok("id" in res);
  const c = await db.customer.findUniqueOrThrow({ where: { id: res.id }, include: { opportunities: true, properties: true, activities: true } });
  assert.equal(c.phone, phone);
  assert.equal(c.opportunities.length, 0);
  assert.equal(c.properties[0].isBilling, true);
  assert.deepEqual(c.activities.map((a) => a.type).sort(), ["customer_added", "note"]);
  assert.equal(await db.customer.count({ where: { id: c.id, NOT: NOT_A_LEAD } }), 0, "not under the Lead chip");

  const again = { ...blank, firstName: `${tag}other`, phone: "", phone2: phone };
  const flagged = await addCustomer(again, office, false);
  assert.ok("same" in flagged && flagged.same[0].id === c.id && flagged.same[0].why === "same phone");
  const byName = await addCustomer(blank, office, false);
  assert.ok("same" in byName && byName.same[0].why === "same name");
  assert.ok("error" in await addCustomer(again, rep, true), "a rep can't copy someone else's customer, even with add anyway");
  assert.ok("id" in await addCustomer(again, office, true));
});

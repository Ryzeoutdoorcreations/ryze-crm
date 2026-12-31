import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { cleanLayout, isSign, type Layout } from "../src/lib/onboarding-layout";

const load = (d: string) => {
  const at = (f: string) => `prisma/onboarding/${d}/${f}`;
  const raw = JSON.parse(readFileSync(at("layout.json"), "utf8")) as Layout, sizes = JSON.parse(readFileSync(at("sizes.json"), "utf8")) as [number, number][];
  return { raw, sizes, layout: cleanLayout(raw, sizes.length), at };
};
for (const [d, signs] of [["sales-rep-2027", 10], ["commission-amendment", 1]] as const) {
  test(`${d}: every page has a picture, every spot is on its page, every signature is required`, () => {
    const { raw, sizes, layout, at } = load(d);
    sizes.forEach((_, i) => assert.ok(existsSync(at(`page-${String(i + 1).padStart(2, "0")}.jpg`))));
    assert.equal(layout.fields.length, raw.fields.length);
    layout.fields.forEach((f, i) => assert.equal(f.targets.length, raw.fields[i].targets.length, f.id));
    for (const f of layout.fields) for (const t of f.targets) { const [w, h] = sizes[t.page - 1]; assert.ok(t.rect[0] >= 0 && t.rect[1] >= 0 && t.rect[2] <= w && t.rect[3] <= h, f.id); }
    const s = layout.fields.filter(isSign);
    assert.equal(s.length, signs);
    assert.ok(s.every((f) => f.required && f.targets.length));
    assert.ok(layout.sections.every((x) => x.pages.length));
  });
  test(`${d}: Payouts can tell it holds the commission tiers`, () => {
    const { raw } = load(d);
    assert.ok(raw.sections.some((s) => /commission structure/i.test(s.title)));
    assert.doesNotMatch(JSON.stringify(raw.sections), /10% of Gross Revenue/);
  });
}

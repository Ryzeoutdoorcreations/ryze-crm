// A discount typed as a percent stays that percent of the price (David 2026-12-17: it kept reverting to $ after saving).
import { test } from "node:test";
import assert from "node:assert/strict";
import { discountFromPercent, applyDiscount } from "../src/lib/quote-math";

test("percent discount in dollars, to the cent", () => {
  assert.equal(discountFromPercent(20000, 10), 2000);
  assert.equal(discountFromPercent(21165.4, 7.5), 1587.41);
  assert.equal(applyDiscount(21000, discountFromPercent(21000, 10)).total, 18900);
});
test("percent is kept between 0 and 100", () => {
  assert.equal(discountFromPercent(1000, -5), 0);
  assert.equal(discountFromPercent(1000, 150), 1000);
  assert.equal(discountFromPercent(-50, 10), 0);
});

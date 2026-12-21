import { test } from "node:test";
import assert from "node:assert/strict";
import { costEach } from "../src/lib/purchasing";

test("same unit keeps the price book material cost", () => {
  assert.equal(costEach(4.25, "sq ft", "sq ft", null), 4.25);
  assert.equal(costEach(4.25, "SF", "sq ft", null), 4.25);
});
test("order-as conversion turns the cost into the vendor's unit", () => {
  // infill: 1 bag per 25 sq ft → a bag costs 25 × the sq ft cost
  assert.equal(costEach(0.4, "sq ft", "bag", { unit: "bag", per: 25, op: "divide", rounding: "down" }), 10);
  assert.equal(costEach(10, "ea", "lb", { unit: "lb", per: 50, op: "multiply", rounding: "up" }), 0.2);
});
test("turf by the sq ft ordered by the lin ft of a 15 ft roll", () => {
  assert.equal(costEach(2, "sq ft", "lin ft", null, 15), 30);
});
test("no cost or unknown conversion stays blank", () => {
  assert.equal(costEach(0, "sq ft", "sq ft", null), 0);
  assert.equal(costEach(3, "ea", "ton", null), 0);
});

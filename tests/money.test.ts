import test from "node:test";
import assert from "node:assert/strict";
import { formatPaise, parseRupeesToPaise, formatDate } from "../src/lib/money.ts";

test("formatPaise uses Indian grouping and exact paise", () => {
  assert.equal(formatPaise(0), "₹0.00");
  assert.equal(formatPaise(5), "₹0.05");
  assert.equal(formatPaise(99999), "₹999.99");
  assert.equal(formatPaise(100000), "₹1,000.00");
  assert.equal(formatPaise(12345678), "₹1,23,456.78");
  assert.equal(formatPaise(1000000000), "₹1,00,00,000.00");
  assert.equal(formatPaise(-150), "-₹1.50");
  assert.equal(formatPaise(null), "₹0.00");
  assert.equal(formatPaise("250000"), "₹2,500.00");
});

test("parseRupeesToPaise is exact and strict", () => {
  assert.equal(parseRupeesToPaise("1500"), 150000);
  assert.equal(parseRupeesToPaise("1,500.5"), 150050);
  assert.equal(parseRupeesToPaise("₹ 0.07"), 7);
  assert.equal(parseRupeesToPaise("19.99"), 1999); // classic float trap: 19.99*100 = 1998.9999999999998
  assert.equal(parseRupeesToPaise("0.29"), 29); // 0.29*100 = 28.999999999999996
  assert.equal(parseRupeesToPaise("1.005"), null);
  assert.equal(parseRupeesToPaise("-5"), null);
  assert.equal(parseRupeesToPaise("abc"), null);
  assert.equal(parseRupeesToPaise(""), null);
  assert.equal(parseRupeesToPaise("12345678901"), null);
});

test("formatDate does not shift timezones", () => {
  assert.equal(formatDate("2026-12-02"), "02/12/2026");
  assert.equal(formatDate(null), "—");
});

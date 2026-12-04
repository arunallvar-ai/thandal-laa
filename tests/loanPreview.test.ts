import test from "node:test";
import assert from "node:assert/strict";
import { addPeriods, previewLoan } from "../src/lib/loanPreview.ts";

// Expected values were produced by the live database (create_loan, migration 0010) in a rolled-back test.

test("interest at start: 10,000 at 10%, 100 daily -> keep 1,000, give 9,000, 100 a day", () => {
  const r = previewLoan({ type: "upfront_interest", principalPaise: 1_000_000, ratePercent: 10, count: 100, frequency: "daily", firstDue: "2026-12-05" });
  assert.deepEqual(r, { upfrontPaise: 100_000, cashPaise: 900_000, perInstalmentPaise: 10_000, lastInstalmentPaise: 10_000, totalCollectPaise: 1_000_000, lastDue: "2027-03-14" });
});

test("monthly interest: 10,000 at 10% for 6 months -> 1,000 a month, 11,000 last", () => {
  const r = previewLoan({ type: "interest_only", principalPaise: 1_000_000, ratePercent: 10, count: 6, frequency: "monthly", firstDue: "2027-01-03" });
  assert.deepEqual(r, { upfrontPaise: 0, cashPaise: 1_000_000, perInstalmentPaise: 100_000, lastInstalmentPaise: 1_100_000, totalCollectPaise: 1_600_000, lastDue: "2027-06-03" });
});

test("monthly interest needs a monthly frequency", () => {
  assert.equal(previewLoan({ type: "interest_only", principalPaise: 1_000_000, ratePercent: 10, count: 6, frequency: "weekly", firstDue: "2027-01-03" }), null);
});

test("standard flat per term: 10,000 at 10%, 10 weekly -> 1,100 each", () => {
  const r = previewLoan({ type: "standard", method: "flat", basis: "per_term", principalPaise: 1_000_000, ratePercent: 10, count: 10, frequency: "weekly", firstDue: "2026-12-11" });
  assert.equal(r?.perInstalmentPaise, 110_000);
  assert.equal(r?.totalCollectPaise, 1_100_000);
  assert.equal(r?.lastDue, "2027-02-12");
});

test("rounding remainder goes to the last instalment", () => {
  const r = previewLoan({ type: "upfront_interest", principalPaise: 1_000_000, ratePercent: 10, count: 3, frequency: "daily", firstDue: "2026-12-05" });
  assert.equal(r?.perInstalmentPaise, 333_333);
  assert.equal(r?.lastInstalmentPaise, 333_334);
});

test("month-end dates clamp like Postgres", () => {
  assert.equal(addPeriods("2027-01-31", "monthly", 1), "2027-02-28");
});

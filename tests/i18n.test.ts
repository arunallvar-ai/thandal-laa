import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { en } from "../src/lib/i18n/en.ts";
import { ta } from "../src/lib/i18n/ta.ts";
import { interpolate } from "../src/lib/i18n/translate.ts";

const enKeys = Object.keys(en).sort();
const taKeys = Object.keys(ta).sort();

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

test("Tamil and English dictionaries have identical keys", () => {
  assert.deepEqual(taKeys, enKeys);
});

test("no empty translations", () => {
  for (const [k, v] of Object.entries(en)) assert.ok(v.trim().length > 0, `en ${k} empty`);
  for (const [k, v] of Object.entries(ta)) assert.ok(v.trim().length > 0, `ta ${k} empty`);
});

test("placeholders match between languages", () => {
  const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
  for (const k of enKeys) {
    assert.equal(ph((ta as Record<string, string>)[k]), ph((en as Record<string, string>)[k]), `placeholder mismatch in ${k}`);
  }
});

test("Tamil dictionary really contains Tamil script", () => {
  const tamilRe = /[஀-௿]/;
  const untranslatable = new Set(["method.upi"]);
  for (const k of taKeys) {
    if (untranslatable.has(k)) continue;
    assert.ok(tamilRe.test((ta as Record<string, string>)[k]), `ta ${k} has no Tamil characters`);
  }
});

test("every literal t('key') used in the source exists", () => {
  // Website and mobile app share the same dictionaries.
  const files = [...walk("src"), ...(statSync("mobile/src", { throwIfNoEntry: false }) ? walk("mobile/src") : [])];
  const missing: string[] = [];
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    for (const m of text.matchAll(/\bt\(\s*"([a-z_]+\.[a-z_]+)"/g)) {
      if (!(m[1] in en)) missing.push(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("every dynamic t(`prefix.${x}`) prefix has entries, and every RPC error code has a message", () => {
  const prefixes = new Set<string>();
  for (const f of walk("src")) {
    for (const m of readFileSync(f, "utf8").matchAll(/\bt\(`([a-z_]+)\./g)) prefixes.add(m[1]);
  }
  for (const p of prefixes) assert.ok(enKeys.some((k) => k.startsWith(`${p}.`)), `no keys for prefix ${p}`);

  const sql = readFileSync("supabase/migrations/0005_rpc.sql", "utf8");
  const codes = new Set([...sql.matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]));
  const lacking = [...codes].filter((c) => !(`err.${c}` in en));
  assert.deepEqual(lacking, [], "RPC error codes without a translation");
});

test("every error code passed to failKey exists", () => {
  const missing: string[] = [];
  for (const f of walk("src")) {
    for (const m of readFileSync(f, "utf8").matchAll(/failKey\("([a-z_]+)"\)/g)) {
      if (!(`err.${m[1]}` in en)) missing.push(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("dynamic enum labels exist for every database enum value used in the UI", () => {
  const need = [
    ...["draft", "active", "closed", "cancelled", "written_off"].map((v) => `status.${v}`),
    ...["pending", "partially_paid", "paid", "waived", "reversed"].map((v) => `pstatus.${v}`),
    ...["submitted", "under_review", "accepted", "partially_accepted", "rejected"].map((v) => `sstatus.${v}`),
    ...["requested", "approved", "rejected", "revoked"].map((v) => `link.${v}`),
    ...["daily", "weekly", "monthly"].map((v) => `freq.${v}`),
    ...["cash", "upi", "bank_transfer", "cheque", "other", "flat", "monthly_flat", "reducing_balance", "fixed_total"].map((v) => `method.${v}`),
    ...["per_term", "per_month", "per_year"].map((v) => `basis.${v}`),
    ...["not_home", "refused", "promised", "no_cash", "other"].map((v) => `attempts.${v}`),
    ...["admin", "agent"].map((v) => `role.${v}`),
    ...["penalty", "interest", "principal"].map((v) => `alloc.${v}`),
  ];
  assert.deepEqual(
    need.filter((k) => !(k in en)),
    [],
  );
});

test("interpolate fills placeholders and leaves unknown ones visible", () => {
  assert.equal(interpolate("Loan {loan} paid {amount}", { loan: "L-1", amount: "₹5.00" }), "Loan L-1 paid ₹5.00");
  assert.equal(interpolate("Hi {name}", {}), "Hi {name}");
});

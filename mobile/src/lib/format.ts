import * as Crypto from "expo-crypto";
// Shared with the website: integer-paise money, IST dates, error codes. No floating point money anywhere.
export { formatPaise, parseRupeesToPaise, formatDate, formatDateTime } from "@shared/money";
export { todayIst, cleanSearch } from "@shared/dates";
export { errorCode } from "@shared/errors";

/** Integer paise -> "500.00" for an editable amount field (empty when zero). */
export function paiseToInput(paise: number): string {
  return paise > 0 ? `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}` : "";
}

/** "₹500" without ".00" when there are no paise: easier to read on a phone. */
export function shortRupees(paise: number | string | null | undefined): string {
  const n = Number(paise ?? 0);
  const whole = Math.trunc(Math.abs(n) / 100);
  const frac = Math.abs(n) % 100;
  const digits = String(whole);
  const grouped = digits.length <= 3 ? digits : `${digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${digits.slice(-3)}`;
  return `${n < 0 ? "-" : ""}₹${grouped}${frac ? `.${String(frac).padStart(2, "0")}` : ""}`;
}

/** Random v4 UUID (idempotency keys). */
export function uuid(): string {
  return Crypto.randomUUID();
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

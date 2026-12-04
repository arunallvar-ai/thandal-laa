import * as Crypto from "expo-crypto";
// Shared with the website: integer-paise money, IST dates, error codes. No floating point money anywhere.
import { formatPaise } from "@shared/money";
export { formatPaise, parseRupeesToPaise, formatDate, formatDateTime } from "@shared/money";
export { todayIst, cleanSearch } from "@shared/dates";
export { errorCode } from "@shared/errors";

/** Integer paise -> "500" for an editable amount field (whole rupees; empty when zero). */
export function paiseToInput(paise: number): string {
  return paise > 0 ? String(Math.round(paise / 100)) : "";
}

/** Same as formatPaise (whole rupees, no decimals); kept as the short name used across the app. */
export function shortRupees(paise: number | string | null | undefined): string {
  return formatPaise(paise);
}

/** Random v4 UUID (idempotency keys). */
export function uuid(): string {
  return Crypto.randomUUID();
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

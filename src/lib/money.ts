// Money is always integer paise. No floating point is used for arithmetic or parsing.

/**
 * Format integer paise as whole Indian-grouped rupees, e.g. 12345600 -> "₹1,23,456". The app shows no decimals:
 * new loans are scheduled in whole rupees (migration 0012); any legacy paise are rounded to the nearest rupee.
 */
export function formatPaise(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "₹0";
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "₹0";
  const neg = n < 0;
  const rupees = Math.round(Math.abs(Math.trunc(n)) / 100);
  const digits = String(rupees);
  let grouped: string;
  if (digits.length <= 3) {
    grouped = digits;
  } else {
    const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    grouped = `${head},${digits.slice(-3)}`;
  }
  return `${neg && rupees > 0 ? "-" : ""}₹${grouped}`;
}

/**
 * Parse a user-typed rupee amount ("1,500", "₹ 1500.5", "1500.50") into integer paise.
 * Returns null when the text is not a plain non-negative amount with at most 2 decimals.
 */
export function parseRupeesToPaise(input: string | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const cleaned = input.replace(/[₹,\s]/g, "");
  const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!m) return null;
  const whole = Number(m[1]);
  const frac = Number((m[2] ?? "").padEnd(2, "0"));
  return whole * 100 + frac;
}

/** DD/MM/YYYY from an ISO date (YYYY-MM-DD) without any timezone shifting. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Date + time in India Standard Time for an ISO timestamp. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

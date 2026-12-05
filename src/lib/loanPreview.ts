// Loan summary shown while the Admin fills in a new loan. Mirrors the database (create_loan / private.build_schedule)
// so the numbers on screen match the schedule the database creates. Integer paise only. Used by the website and the app.

export type LoanType = "standard" | "upfront_interest" | "interest_only";
export type Frequency = "daily" | "weekly" | "monthly";

export interface PreviewInput {
  type: LoanType;
  principalPaise: number;
  ratePercent: number | null;
  count: number;
  frequency: Frequency;
  firstDue: string; // YYYY-MM-DD
  /** Agency's approved method/basis, used only by the standard type. */
  method?: string | null;
  basis?: string | null;
  fixedTotalPaise?: number | null;
}

export interface Preview {
  /** Interest kept when the loan is given (interest-at-start loans). */
  upfrontPaise: number;
  /** Cash handed to the borrower. */
  cashPaise: number;
  /** A normal instalment (the first one). */
  perInstalmentPaise: number;
  /** The last instalment (differs for monthly-interest loans and rounding). */
  lastInstalmentPaise: number;
  /** Everything collected through instalments. */
  totalCollectPaise: number;
  lastDue: string;
}

/** Round paise to the nearest whole rupee (mirror of private.whole_rupees). */
const wholeRupees = (paise: number) => Math.round(paise / 100) * 100;
/** Whole-rupee share per instalment, rounded down (the last instalment takes the remainder). */
const share = (paise: number, n: number) => Math.floor(paise / n / 100) * 100;

export function addPeriods(date: string, frequency: Frequency, k: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = frequency === "monthly" ? new Date(Date.UTC(y, m - 1 + k, d)) : new Date(Date.UTC(y, m - 1, d + (frequency === "weekly" ? 7 * k : k)));
  if (frequency === "monthly" && dt.getUTCDate() !== d) dt.setUTCDate(0); // 31 Jan + 1 month -> 28/29 Feb, like Postgres
  return dt.toISOString().slice(0, 10);
}

/** Returns null when the inputs are incomplete or the method cannot be previewed exactly (reducing balance). */
export function previewLoan(i: PreviewInput): Preview | null {
  const p = i.principalPaise;
  const n = i.count;
  if (!Number.isInteger(p) || p <= 0 || !Number.isInteger(n) || n < 1 || n > 3650 || !/^\d{4}-\d{2}-\d{2}$/.test(i.firstDue)) return null;
  const lastDue = addPeriods(i.firstDue, i.frequency, n - 1);
  const r = i.ratePercent;

  if (i.type === "upfront_interest") {
    if (r === null || !Number.isFinite(r) || r < 0 || r >= 100) return null;
    const upfront = wholeRupees((p * r) / 100);
    const each = share(p, n);
    return { upfrontPaise: upfront, cashPaise: p - upfront, perInstalmentPaise: each, lastInstalmentPaise: p - each * (n - 1), totalCollectPaise: p, lastDue };
  }
  if (i.type === "interest_only") {
    if (i.frequency !== "monthly" || r === null || !Number.isFinite(r) || r < 0) return null;
    const monthly = wholeRupees((p * r) / 100);
    return { upfrontPaise: 0, cashPaise: p, perInstalmentPaise: monthly, lastInstalmentPaise: monthly + p, totalCollectPaise: monthly * n + p, lastDue };
  }

  let interest: number;
  if (i.method === "fixed_total") {
    if (!i.fixedTotalPaise || i.fixedTotalPaise < p) return null;
    interest = i.fixedTotalPaise - p;
  } else if (i.method === "flat" || i.method === "monthly_flat") {
    if (r === null || !Number.isFinite(r) || r < 0) return null;
    const mpp = i.frequency === "daily" ? 1 / 30 : i.frequency === "weekly" ? 7 / 30 : 1;
    const units = i.basis === "per_term" ? 1 : i.basis === "per_month" ? n * mpp : n * mpp / 12;
    interest = wholeRupees((p * r * units) / 100);
  } else {
    return null;
  }
  const pEach = share(p, n);
  const iEach = share(interest, n);
  return {
    upfrontPaise: 0,
    cashPaise: p,
    perInstalmentPaise: pEach + iEach,
    lastInstalmentPaise: p - pEach * (n - 1) + (interest - iEach * (n - 1)),
    totalCollectPaise: p + interest,
    lastDue,
  };
}

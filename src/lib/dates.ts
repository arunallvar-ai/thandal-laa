/** Today's date (YYYY-MM-DD) in India Standard Time. */
export function todayIst(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Strip characters that have meaning inside a PostgREST .or() filter or an ilike pattern. */
export function cleanSearch(q: string | undefined): string {
  return (q ?? "").replace(/[,()%*\\_:"']/g, " ").trim().slice(0, 60);
}

export const PAGE_SIZE = 25;

export function pageOf(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 10000 ? n : 1;
}

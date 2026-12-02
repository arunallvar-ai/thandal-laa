/** Map a PostgREST/Postgres error to a stable code. RPCs raise short snake_case codes (e.g. financial_rules_pending). */
export function errorCode(e: { message?: string; code?: string } | null | undefined): string {
  if (!e) return "unknown";
  const m = (e.message ?? "").trim();
  if (/^[a-z_]+$/.test(m)) return m;
  switch (e.code) {
    case "23505":
      return "duplicate";
    case "23514":
    case "22P02":
    case "22007":
    case "22008":
    case "23502":
      return "invalid_value";
    case "42501":
      return "forbidden";
    default:
      return "unknown";
  }
}

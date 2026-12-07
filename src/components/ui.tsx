import Link from "next/link";
import type { ReactNode } from "react";
import { formatPaise } from "@/lib/money";

export function Stat({ label, value, money = false, danger = false }: { label: string; value: number | string | null | undefined; money?: boolean; danger?: boolean }) {
  return (
    <div className={`stat${danger && Number(value) > 0 ? " danger" : ""}`}>
      <div className="label">{label}</div>
      <div className="value">{money ? formatPaise(value as number) : String(value ?? 0)}</div>
    </div>
  );
}

/** Green hero card from the designs: "Collected today ₹X of ₹Y expected" with a progress bar. Display only. */
export function Hero({ label, collected, expected, ofLabel, foot }: { label: string; collected: number | null | undefined; expected: number | null | undefined; ofLabel: (amount: string) => string; foot?: ReactNode }) {
  const c = Number(collected ?? 0);
  const e = Number(expected ?? 0);
  const pct = e > 0 ? Math.min(100, Math.round((c / e) * 100)) : 0;
  return (
    <div className="hero">
      <div className="top">
        <span>{label}</span>
        <span className="pct">{pct}%</span>
      </div>
      <div className="big">
        {formatPaise(c)}
        <span className="of">{ofLabel(formatPaise(e))}</span>
      </div>
      <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${pct}%` }} />
      </div>
      {foot ? <div className="foot">{foot}</div> : null}
    </div>
  );
}

export function Badge({ children, tone }: { children: ReactNode; tone?: "danger" | "ok" | "warn" }) {
  return <span className={`badge ${tone ?? ""}`}>{children}</span>;
}

export function Pager({ base, page, hasNext, prev, next, params }: { base: string; page: number; hasNext: boolean; prev: string; next: string; params?: Record<string, string> }) {
  const mk = (p: number) => {
    const sp = new URLSearchParams(params ?? {});
    sp.set("page", String(p));
    return `${base}?${sp.toString()}`;
  };
  if (page <= 1 && !hasNext) return null;
  return (
    <div className="pager">
      {page > 1 ? <Link href={mk(page - 1)}>← {prev}</Link> : <span />}
      {hasNext ? <Link href={mk(page + 1)}>{next} →</Link> : <span />}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="muted">{children}</p>;
}

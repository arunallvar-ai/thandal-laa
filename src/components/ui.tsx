import Link from "next/link";
import type { ReactNode } from "react";
import { formatPaise } from "@/lib/money";

type StatValue = number | string | null | undefined;

const show = (value: StatValue, money: boolean) => (money ? formatPaise(value as number) : String(value ?? 0));

export function Stat({ label, value, money = false, tone }: { label: string; value: StatValue; money?: boolean; tone?: "danger" }) {
  return (
    <div className={`stat ${tone ?? ""}`}>
      <div className="label">{label}</div>
      <div className="value">{show(value, money)}</div>
    </div>
  );
}

/** A compact label / value row for secondary numbers inside a <dl className="kv">. */
export function MiniStat({ label, value, money = false }: { label: string; value: StatValue; money?: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{show(value, money)}</dd>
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

import Link from "next/link";
import type { ReactNode } from "react";
import { formatPaise } from "@/lib/money";

export function Stat({ label, value, money = false }: { label: string; value: number | string | null | undefined; money?: boolean }) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className="value">{money ? formatPaise(value as number) : String(value ?? 0)}</div>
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

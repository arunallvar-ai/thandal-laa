"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** A <details> dropdown that also closes on outside tap or Escape. Works without JS as a plain toggle. */
export function MenuPopover({ label, summary, children }: { label: string; summary: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details className="menu" ref={ref}>
      <summary aria-label={label}>{summary}</summary>
      <div className="menupanel">{children}</div>
    </details>
  );
}

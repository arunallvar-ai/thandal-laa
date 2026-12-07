"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/Icon";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
}

/** Which nav item matches the current URL. "/app/loans?due=1" (Collect) and "/app/loans" are told apart by the query. */
function useActive(items: NavItem[]) {
  const path = usePathname();
  const sp = useSearchParams();
  const score = (href: string) => {
    const [p, q] = href.split("?");
    if (q) {
      const [k, v] = q.split("=");
      return path === p && sp.get(k) === v ? 3 : -1;
    }
    if (path === p) return 2;
    if (p !== "/app" && p !== "/me" && path.startsWith(p + "/")) return 1;
    return -1;
  };
  let best = -1;
  let hit: string | null = null;
  for (const it of items) {
    const s = score(it.href);
    if (s > best) {
      best = s;
      hit = it.href;
    }
  }
  // Plain /app/loans is not "active" while the Collect filter is on.
  if (hit === "/app/loans" && sp.get("due") === "1") hit = items.find((i) => i.href.includes("due=1"))?.href ?? hit;
  return hit;
}

export function SideNav({ items }: { items: NavItem[] }) {
  const active = useActive(items);
  return (
    <nav className="sidenav" aria-label="Main">
      {items.map((it) => (
        <Link key={it.href} href={it.href} className={it.href === active ? "active" : undefined} aria-current={it.href === active ? "page" : undefined}>
          <Icon name={it.icon} size={18} />
          {it.label}
        </Link>
      ))}
    </nav>
  );
}

/** Chip row for sections without a sidebar (borrower area). */
export function ChipNav({ items }: { items: NavItem[] }) {
  const active = useActive(items);
  return (
    <nav className="main" aria-label="Sections">
      {items.map((it) => (
        <Link key={it.href} href={it.href} className={it.href === active ? "active" : undefined}>
          {it.label}
        </Link>
      ))}
    </nav>
  );
}

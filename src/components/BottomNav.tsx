"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Path prefixes that mark this tab as current. The first is matched exactly when it is the area root. */
  match: string[];
}

/** Phone tab bar (design system: dark pill marks the current tab). Hidden on wide screens, where the sidebar or chips take over. */
export function BottomNav({ items, root }: { items: NavItem[]; root: string }) {
  const path = usePathname();
  const isOn = (item: NavItem) => item.match.some((m) => (m === root ? path === root : path === m || path.startsWith(`${m}/`)));
  return (
    <nav className="tabbar" aria-label="Main">
      {items.map((item) => {
        const on = isOn(item);
        return (
          <Link key={item.href} href={item.href} className={on ? "active" : undefined} aria-current={on ? "page" : undefined}>
            <span className="pill">
              <Icon name={item.icon} size={20} />
            </span>
            <span className="lbl">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

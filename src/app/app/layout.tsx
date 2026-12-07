import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { SideNav, TabBar, type NavItem } from "@/components/NavLinks";
import type { IconName } from "@/components/Icon";
import { getSession } from "@/lib/session";
import { getT, type Key } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.active) redirect("/");
  const { t, lang } = await getT();
  const isAdmin = session.active.role === "admin";

  const items: [string, Key, IconName][] = [
    ["/app", "nav.dashboard", "layout-dashboard"],
    ["/app/loans?due=1", "nav.collect", "list-checks"],
    ["/app/borrowers", "nav.borrowers", "contact"],
    ["/app/loans", "nav.loans", "file-text"],
    ["/app/collections", "nav.collections", "receipt"],
    ["/app/penalties", "nav.penalties", "circle-alert"],
    ["/app/settlements", "nav.settlements", "wallet"],
  ];
  if (isAdmin) {
    items.push(["/app/agents", "nav.agents", "users"], ["/app/settings", "nav.settings", "settings"]);
  }
  const nav: NavItem[] = items.map(([href, key, icon]) => ({ href, label: t(key), icon }));
  // Phone tab bar: agents start the day on Collect; admins on the dashboard. Everything else sits under "More".
  const order = isAdmin ? ["/app", "/app/loans?due=1", "/app/borrowers", "/app/loans"] : ["/app/loans?due=1", "/app", "/app/collections", "/app/settlements"];
  const tabs = [...order.map((h) => nav.find((n) => n.href === h)!), ...nav.filter((n) => !order.includes(n.href))];
  const initials = (session.fullName || session.email || "?")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  return (
    <div className="shell">
      <aside className="side">
        <Link href="/app" className="wordmark">
          thandal laa
        </Link>
        <div className="org">{session.active.org.name}</div>
        <Suspense>
          <SideNav items={nav} />
        </Suspense>
        <div className="me">
          <span className="avatar" aria-hidden="true">
            {initials}
          </span>
          <span>{session.fullName || session.email}</span>
        </div>
      </aside>
      <div className="shell-main">
        <Header session={session} lang={lang} t={t} area="app" />
        {session.active.platformOnly ? (
          <p className="msg warn" role="status" style={{ margin: "12px 28px 0" }}>
            {t("platform.banner")}
          </p>
        ) : null}
        <main>{children}</main>
      </div>
      <Suspense>
        <TabBar items={tabs} primary={4} moreLabel={t("nav.more")} />
      </Suspense>
    </div>
  );
}

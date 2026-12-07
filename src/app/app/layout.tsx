import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { BottomNav, type NavItem as TabItem } from "@/components/BottomNav";
import { SideNav, type NavItem } from "@/components/NavLinks";
import type { IconName } from "@/components/Icon";
import { getSession } from "@/lib/session";
import { getT, type Key } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

/** Pages reached through the "More" tab on phones. */
const MORE_PATHS = ["/app/more", "/app/collections", "/app/penalties", "/app/settlements", "/app/agents", "/app/settings"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.active) redirect("/");
  const { t, lang } = await getT();
  const isAdmin = session.active.role === "admin";

  // Desktop sidebar: every section the role can open.
  const side: [string, Key, IconName][] = [
    ["/app", "nav.dashboard", "layout-dashboard"],
    ["/app/loans?due=1", "nav.collect", "list-checks"],
    ["/app/borrowers", "nav.borrowers", "contact"],
    ["/app/loans", "nav.loans", "file-text"],
    ["/app/collections", "nav.collections", "receipt"],
    ["/app/penalties", "nav.penalties", "circle-alert"],
    ["/app/settlements", "nav.settlements", "wallet"],
  ];
  if (isAdmin) side.push(["/app/agents", "nav.agents", "users"], ["/app/settings", "nav.settings", "settings"]);
  const nav: NavItem[] = side.map(([href, key, icon]) => ({ href, label: t(key), icon }));

  // Phone tab bar: four tabs, the rest under "More".
  const tabs: TabItem[] = [
    { href: "/app", label: t("nav.home"), icon: "house", match: ["/app"] },
    isAdmin
      ? { href: "/app/loans", label: t("nav.loans"), icon: "file-text", match: ["/app/loans"] }
      : { href: "/app/loans?due=1", label: t("nav.collect"), icon: "list-checks", match: ["/app/loans"] },
    { href: "/app/borrowers", label: t("nav.borrowers"), icon: "contact", match: ["/app/borrowers"] },
    { href: "/app/more", label: t("nav.more"), icon: "menu", match: MORE_PATHS },
  ];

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
          <p className="msg warn banner" role="status">
            {t("platform.banner")}
          </p>
        ) : null}
        <main>{children}</main>
      </div>
      <BottomNav items={tabs} root="/app" />
    </div>
  );
}

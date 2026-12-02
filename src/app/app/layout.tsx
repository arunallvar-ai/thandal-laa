import Link from "next/link";
import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { getSession } from "@/lib/session";
import { getT, type Key } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.active) redirect("/");
  const { t, lang } = await getT();
  const isAdmin = session.active.role === "admin";

  const items: [string, Key][] = [
    ["/app", "nav.dashboard"],
    ["/app/loans?due=1", "nav.collect"],
    ["/app/borrowers", "nav.borrowers"],
    ["/app/loans", "nav.loans"],
    ["/app/collections", "nav.collections"],
    ["/app/penalties", "nav.penalties"],
    ["/app/settlements", "nav.settlements"],
  ];
  if (isAdmin) {
    items.push(["/app/agents", "nav.agents"], ["/app/settings", "nav.settings"]);
  }

  return (
    <>
      <Header session={session} lang={lang} t={t} area="app" />
      <nav className="main" aria-label="Main">
        {items.map(([href, key]) => (
          <Link key={href} href={href}>
            {t(key)}
          </Link>
        ))}
      </nav>
      {session.active.platformOnly ? (
        <p className="muted" role="status" style={{ margin: "8px 12px" }}>
          {t("platform.banner")}
        </p>
      ) : null}
      <main>{children}</main>
    </>
  );
}

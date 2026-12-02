import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { BottomNav, type NavItem } from "@/components/BottomNav";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

/** Pages reached through the "More" tab. */
const MORE_PATHS = ["/app/more", "/app/collections", "/app/penalties", "/app/settlements", "/app/agents", "/app/settings"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.active) redirect("/");
  const { t, lang } = await getT();
  const isAdmin = session.active.role === "admin";

  const items: NavItem[] = [
    { href: "/app", label: t("nav.home"), icon: "home", match: ["/app"] },
    isAdmin
      ? { href: "/app/loans", label: t("nav.loans"), icon: "loans", match: ["/app/loans"] }
      : { href: "/app/loans?due=1", label: t("nav.collect"), icon: "collect", match: ["/app/loans"] },
    { href: "/app/borrowers", label: t("nav.borrowers"), icon: "people", match: ["/app/borrowers"] },
    { href: "/app/more", label: t("nav.more"), icon: "more", match: MORE_PATHS },
  ];

  return (
    <div className="shell">
      <Header session={session} lang={lang} t={t} area="app" />
      {session.active.platformOnly ? (
        <p className="msg warn banner" role="status">
          {t("platform.banner")}
        </p>
      ) : null}
      <main>{children}</main>
      <BottomNav items={items} root="/app" />
    </div>
  );
}

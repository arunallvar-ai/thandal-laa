import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { BottomNav, type NavItem } from "@/components/BottomNav";
import { ChipNav } from "@/components/NavLinks";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function MeLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { t, lang } = await getT();
  const items: NavItem[] = [
    { href: "/me", label: t("nav.home"), icon: "house", match: ["/me", "/me/verify"] },
    { href: "/me/loans", label: t("nav.loans"), icon: "wallet", match: ["/me/loans"] },
    { href: "/me/agencies", label: t("me.agencies"), icon: "building-2", match: ["/me/agencies"] },
    { href: "/me/notifications", label: t("me.notifications"), icon: "bell", match: ["/me/notifications"] },
  ];
  return (
    <div className="shell me-shell">
      <div className="shell-main">
        <Header session={session} lang={lang} t={t} area="me" />
        {/* Chips on wide screens; the bottom tab bar replaces them on phones. */}
        <div className="me-chips">
          <Suspense>
            <ChipNav items={items} />
          </Suspense>
        </div>
        <main>{children}</main>
      </div>
      <BottomNav items={items} root="/me" />
    </div>
  );
}

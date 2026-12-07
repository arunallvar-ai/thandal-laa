import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { ChipNav, TabBar, type NavItem } from "@/components/NavLinks";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function MeLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { t, lang } = await getT();
  const nav: NavItem[] = [
    { href: "/me", label: t("nav.dashboard"), icon: "house" },
    { href: "/me/loans", label: t("nav.loans"), icon: "wallet" },
    { href: "/me/agencies", label: t("me.agencies"), icon: "building-2" },
    { href: "/me/notifications", label: t("me.notifications"), icon: "bell" },
  ];
  return (
    <>
      <Header session={session} lang={lang} t={t} area="me" />
      {/* Chips on desktop; the bottom tab bar replaces them on phones. */}
      <div className="me-chips">
        <Suspense>
          <ChipNav items={nav} />
        </Suspense>
      </div>
      <main>{children}</main>
      <Suspense>
        <TabBar items={nav} primary={4} moreLabel={t("nav.more")} />
      </Suspense>
    </>
  );
}

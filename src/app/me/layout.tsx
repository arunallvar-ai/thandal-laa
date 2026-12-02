import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { BottomNav, type NavItem } from "@/components/BottomNav";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function MeLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { t, lang } = await getT();
  const items: NavItem[] = [
    { href: "/me", label: t("nav.home"), icon: "home", match: ["/me", "/me/verify"] },
    { href: "/me/loans", label: t("nav.loans"), icon: "loans", match: ["/me/loans"] },
    { href: "/me/agencies", label: t("me.agencies"), icon: "building", match: ["/me/agencies"] },
    { href: "/me/notifications", label: t("me.notifications"), icon: "bell", match: ["/me/notifications"] },
  ];
  return (
    <div className="shell">
      <Header session={session} lang={lang} t={t} area="me" />
      <main>{children}</main>
      <BottomNav items={items} root="/me" />
    </div>
  );
}

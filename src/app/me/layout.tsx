import Link from "next/link";
import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function MeLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { t, lang } = await getT();
  return (
    <>
      <Header session={session} lang={lang} t={t} area="me" />
      <nav className="main" aria-label="Main">
        <Link href="/me">{t("nav.dashboard")}</Link>
        <Link href="/me/loans">{t("nav.loans")}</Link>
        <Link href="/me/agencies">{t("me.agencies")}</Link>
        <Link href="/me/notifications">{t("me.notifications")}</Link>
      </nav>
      <main>{children}</main>
    </>
  );
}

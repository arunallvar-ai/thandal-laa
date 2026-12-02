import Link from "next/link";
import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { ActionForm } from "@/components/ActionForm";
import { createAgencyAction } from "@/app/actions/auth";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Welcome" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const { t, lang } = await getT();
  return (
    <>
      <Header session={session} lang={lang} t={t} area="me" />
      <main>
        <h1>{t("onboarding.title")}</h1>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{t("onboarding.create_agency")}</h2>
          <p className="muted">{t("onboarding.create_hint")}</p>
          <ActionForm action={createAgencyAction} submit={t("onboarding.create_btn")}>
            <label>
              {t("settings.agency_name")}
              <input name="name" required minLength={2} maxLength={120} />
            </label>
            <label>
              {t("settings.language")}
              <select name="language" defaultValue={lang}>
                <option value="en">English</option>
                <option value="ta">தமிழ்</option>
              </select>
            </label>
          </ActionForm>
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{t("onboarding.agent_title")}</h2>
          <p className="muted">{t("onboarding.agent_hint")}</p>
          <p>
            <strong>{session.email}</strong>
          </p>
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{t("onboarding.borrower_title")}</h2>
          <p className="muted">{t("onboarding.borrower_hint")}</p>
          <Link className="btn secondary" href="/me/verify">
            {t("onboarding.borrower_btn")}
          </Link>
        </div>
      </main>
    </>
  );
}

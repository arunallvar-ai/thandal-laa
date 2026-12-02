import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { ActionForm } from "@/components/ActionForm";
import { signupAction } from "@/app/actions/auth";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Sign up" };

export default async function SignupPage() {
  const { t } = await getT();
  return (
    <AuthShell title={t("auth.signup")}>
      <ActionForm action={signupAction} submit={t("auth.signup")}>
        <label>
          {t("auth.full_name")}
          <input name="full_name" autoComplete="name" required minLength={2} />
        </label>
        <label>
          {t("auth.email")}
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          {t("auth.password")}
          <input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        <p className="muted">{t("auth.password_hint")}</p>
      </ActionForm>
      <p>
        {t("auth.have_account")} <Link href="/login">{t("auth.login")}</Link>
      </p>
    </AuthShell>
  );
}

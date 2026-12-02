import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { ActionForm } from "@/components/ActionForm";
import { loginAction } from "@/app/actions/auth";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Login" };

export default async function LoginPage() {
  const { t } = await getT();
  return (
    <AuthShell title={t("auth.login")}>
      <ActionForm action={loginAction} submit={t("auth.login")}>
        <label>
          {t("auth.email")}
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          {t("auth.password")}
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
      </ActionForm>
      <p>
        <Link href="/forgot-password">{t("auth.forgot")}</Link>
      </p>
      <p>
        {t("auth.no_account")} <Link href="/signup">{t("auth.signup")}</Link>
      </p>
    </AuthShell>
  );
}

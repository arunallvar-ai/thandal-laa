import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { ActionForm } from "@/components/ActionForm";
import { forgotPasswordAction } from "@/app/actions/auth";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Forgot password" };

export default async function ForgotPage() {
  const { t } = await getT();
  return (
    <AuthShell title={t("auth.forgot")}>
      <ActionForm action={forgotPasswordAction} submit={t("auth.send_reset")}>
        <label>
          {t("auth.email")}
          <input name="email" type="email" autoComplete="email" required />
        </label>
      </ActionForm>
      <p>
        <Link href="/login">{t("auth.login")}</Link>
      </p>
    </AuthShell>
  );
}

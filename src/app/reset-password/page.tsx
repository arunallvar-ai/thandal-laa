import { AuthShell } from "@/components/AuthShell";
import { ActionForm } from "@/components/ActionForm";
import { resetPasswordAction } from "@/app/actions/auth";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Reset password" };

export default async function ResetPage() {
  const { t } = await getT();
  return (
    <AuthShell title={t("auth.new_password")}>
      <ActionForm action={resetPasswordAction} submit={t("common.save")}>
        <label>
          {t("auth.password")}
          <input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        <p className="muted">{t("auth.password_hint")}</p>
      </ActionForm>
    </AuthShell>
  );
}

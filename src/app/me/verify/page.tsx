import { redirect } from "next/navigation";
import { PhoneVerify } from "@/components/PhoneVerify";
import { claimIdentityAction } from "@/app/actions/me";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Verify mobile" };

export default async function VerifyPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.hasBorrowerIdentity) redirect("/me");
  const { t } = await getT();
  return (
    <>
      <h1>{t("me.verify_title")}</h1>
      <div className="card">
        <p className="muted">{t("me.verify_hint")}</p>
        <PhoneVerify
          claim={claimIdentityAction}
          labels={{
            mobile: t("borrowers.mobile"),
            sendCode: t("me.send_code"),
            code: t("me.code"),
            verify: t("me.verify_btn"),
            sent: t("me.code_sent"),
            failed: t("me.verify_failed"),
            notConfigured: t("me.sms_not_configured"),
          }}
        />
      </div>
    </>
  );
}

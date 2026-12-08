import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { ActionForm } from "@/components/ActionForm";
import { GpsField } from "@/components/GpsField";
import { FileUploadField } from "@/components/FileUploadField";
import { registerBorrowerAction } from "@/app/actions/business";

export const metadata = { title: "Register borrower" };

export default async function NewBorrowerPage() {
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const isAdmin = active.role === "admin";

  const { data: agents } = isAdmin
    ? await supabase.from("member_directory").select("user_id, full_name, email").eq("organization_id", active.organization_id).eq("role", "agent").eq("status", "active")
    : { data: null };

  return (
    <>
      <h1>{t("borrowers.register")}</h1>
      <div className="card">
        <ActionForm action={registerBorrowerAction} submit={t("borrowers.register")}>
          <label>
            {t("borrowers.full_name")}
            <input name="full_name" required minLength={2} maxLength={120} autoComplete="off" />
          </label>
          <label>
            {t("borrowers.mobile")}
            <input name="mobile" type="tel" inputMode="numeric" required placeholder="98765 43210" autoComplete="off" />
          </label>
          <label>
            {t("borrowers.house")}
            <input name="house" maxLength={120} />
          </label>
          <label>
            {t("borrowers.street")}
            <input name="street" maxLength={120} />
          </label>
          <label>
            {t("borrowers.village")}
            <input name="village" maxLength={120} />
          </label>
          <label>
            {t("borrowers.referred_by")}
            <input name="referred_by_text" maxLength={120} />
          </label>
          {isAdmin ? (
            <label>
              {t("borrowers.assigned_agent")}
              <select name="assigned_agent_id" defaultValue="">
                <option value="">—</option>
                {(agents ?? []).map((a: { user_id: string; full_name: string | null; email: string | null }) => (
                  <option key={a.user_id} value={a.user_id}>
                    {a.full_name || a.email}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <GpsField
            labels={{
              capture: t("gps.capture"),
              captured: t("gps.captured"),
              unavailable: t("gps.unavailable"),
              denied: t("gps.denied"),
              clear: t("gps.clear"),
            }}
          />
          <p className="muted">{t("gps.hint")}</p>
          <FileUploadField
            name="photo_path"
            bucket="borrower-photos"
            orgId={active.organization_id}
            label={t("borrowers.photo")}
            uploadedLabel={t("upload.done")}
            errorLabel={t("upload.error")}
            capture
          />
          <label>
            {t("borrowers.id_proof_type")}
            <select name="id_proof_type" defaultValue="aadhaar">
              {(["aadhaar", "driving_licence", "voter_id", "pan", "ration_card", "other"] as const).map((p) => (
                <option key={p} value={p}>
                  {t(`proof.${p}`)}
                </option>
              ))}
            </select>
          </label>
          <FileUploadField
            name="id_proof_path"
            bucket="borrower-photos"
            orgId={active.organization_id}
            label={t("borrowers.id_proof")}
            uploadedLabel={t("upload.done")}
            errorLabel={t("upload.error")}
            capture
          />
          <p className="muted">{t("borrowers.id_proof_hint")}</p>
        </ActionForm>
      </div>
    </>
  );
}

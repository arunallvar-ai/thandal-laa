import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { ActionForm } from "@/components/ActionForm";
import { FileUploadField } from "@/components/FileUploadField";
import { updateAgencyAction, updateSettingsAction } from "@/app/actions/business";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  if (active.role !== "admin") redirect("/app");
  const { t } = await getT();
  const supabase = await createClient();
  const org = active.organization_id;

  const [{ data: o }, { data: s }] = await Promise.all([
    supabase.from("organizations").select("name, address, contact_phone, contact_email, default_language, logo_path").eq("id", org).maybeSingle(),
    supabase.from("organization_settings").select("*").eq("organization_id", org).maybeSingle(),
  ]);
  const order: string[] = (s?.allocation_order as string[] | null) ?? ["", "", ""];
  const parts = ["penalty", "interest", "principal"];

  return (
    <>
      <h1>{t("nav.settings")}</h1>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>{t("settings.agency")}</h2>
        <ActionForm action={updateAgencyAction} submit={t("common.save")}>
          <label>
            {t("settings.agency_name")}
            <input name="name" defaultValue={(o?.name as string) ?? ""} required minLength={2} />
          </label>
          <label>
            {t("settings.address")}
            <input name="address" defaultValue={(o?.address as string) ?? ""} />
          </label>
          <label>
            {t("settings.phone")}
            <input name="phone" defaultValue={(o?.contact_phone as string) ?? ""} />
          </label>
          <label>
            {t("auth.email")}
            <input name="email" type="email" defaultValue={(o?.contact_email as string) ?? ""} />
          </label>
          <label>
            {t("settings.language")}
            <select name="language" defaultValue={(o?.default_language as string) ?? "en"}>
              <option value="en">English</option>
              <option value="ta">தமிழ்</option>
            </select>
          </label>
          <FileUploadField
            name="logo_path"
            bucket="agency-logos"
            orgId={org}
            label={t("settings.logo")}
            uploadedLabel={t("upload.done")}
            errorLabel={t("upload.error")}
            initialPath={(o?.logo_path as string) ?? ""}
          />
        </ActionForm>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>{t("settings.rules")}</h2>
        <p className={`msg ${s?.financial_rules_status === "approved" ? "ok" : "warn"}`}>
          {s?.financial_rules_status === "approved" ? t("settings.rules_approved") : t("dash.rules_pending")}
        </p>
        <p className="muted">{t("settings.rules_hint")}</p>
        <ActionForm action={updateSettingsAction} submit={t("common.save")}>
          <label>
            {t("settings.interest_method")}
            <select name="interest_method" defaultValue={(s?.interest_method as string) ?? ""}>
              <option value="">— {t("settings.not_set")} —</option>
              <option value="flat">{t("method.flat")}</option>
              <option value="monthly_flat">{t("method.monthly_flat")}</option>
              <option value="reducing_balance">{t("method.reducing_balance")}</option>
              <option value="fixed_total">{t("method.fixed_total")}</option>
            </select>
          </label>
          <label>
            {t("settings.rate_basis")}
            <select name="rate_basis" defaultValue={(s?.rate_basis as string) ?? ""}>
              <option value="">— {t("settings.not_set")} —</option>
              <option value="per_term">{t("basis.per_term")}</option>
              <option value="per_month">{t("basis.per_month")}</option>
              <option value="per_year">{t("basis.per_year")}</option>
            </select>
          </label>
          <fieldset>
            <legend>{t("settings.allocation")}</legend>
            {[0, 1, 2].map((i) => (
              <label key={i}>
                {i + 1}.
                <select name={`alloc${i + 1}`} defaultValue={order[i] ?? ""}>
                  <option value="">— {t("settings.not_set")} —</option>
                  {parts.map((p) => (
                    <option key={p} value={p}>
                      {t(`alloc.${p}` as never)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>
          <label>
            {t("settings.advance")}
            <select name="advance_policy" defaultValue={(s?.advance_policy as string) ?? ""}>
              <option value="">— {t("settings.not_set")} —</option>
              <option value="credit_balance">{t("advance.credit_balance")}</option>
              <option value="reject">{t("advance.reject")}</option>
            </select>
          </label>
          <label>
            {t("settings.grace_days")}
            <input name="overdue_grace_days" type="number" min={0} max={365} defaultValue={(s?.overdue_grace_days as number) ?? 0} />
          </label>
          <label>
            {t("settings.loan_prefix")}
            <input name="loan_number_prefix" maxLength={6} pattern="[A-Za-z0-9]{0,6}" defaultValue={(s?.loan_number_prefix as string) ?? ""} placeholder="SM" />
          </label>
          <label className="check">
            <input type="checkbox" name="agent_can_register_borrowers" defaultChecked={Boolean(s?.agent_can_register_borrowers)} />
            <span>{t("settings.agent_register")}</span>
          </label>
          <label className="check">
            <input type="checkbox" name="agent_can_add_penalties" defaultChecked={Boolean(s?.agent_can_add_penalties)} />
            <span>{t("settings.agent_penalty")}</span>
          </label>
          <label>
            {t("settings.rules_status")}
            <select name="financial_rules_status" defaultValue={(s?.financial_rules_status as string) ?? "pending"}>
              <option value="pending">{t("settings.status_pending")}</option>
              <option value="approved">{t("settings.status_approved")}</option>
            </select>
          </label>
          <label>
            {t("settings.change_reason")}
            <input name="reason" maxLength={300} />
          </label>
        </ActionForm>
      </div>
    </>
  );
}

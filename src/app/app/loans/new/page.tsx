import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { ActionForm } from "@/components/ActionForm";
import { createLoanAction } from "@/app/actions/business";
import { todayIst } from "@/lib/dates";

export const metadata = { title: "New loan" };

export default async function NewLoanPage({ searchParams }: { searchParams: Promise<{ borrower?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  if (active.role !== "admin") redirect("/app/loans");
  const { t } = await getT();
  const supabase = await createClient();

  const [{ data: borrowers }, { data: agents }, { data: settings }] = await Promise.all([
    supabase.from("agency_borrowers").select("id, full_name, mobile").eq("organization_id", active.organization_id).eq("status", "active").order("full_name").limit(1000),
    supabase.from("member_directory").select("user_id, full_name, email").eq("organization_id", active.organization_id).eq("role", "agent").eq("status", "active"),
    supabase.from("organization_settings").select("financial_rules_status, interest_method, rate_basis").eq("organization_id", active.organization_id).maybeSingle(),
  ]);
  const approved = settings?.financial_rules_status === "approved";
  const method = settings?.interest_method as string | null | undefined;
  const today = todayIst();

  return (
    <>
      <h1>{t("loans.new")}</h1>
      {!approved ? (
        <p className="msg warn">
          {t("dash.rules_pending")} <Link href="/app/settings">{t("nav.settings")}</Link>
        </p>
      ) : (
        <p className="muted">
          {t("loans.rules_in_force")}: {t(`method.${method ?? "flat"}` as never)} / {t(`basis.${(settings?.rate_basis as string) ?? "per_term"}` as never)}
        </p>
      )}
      <div className="card">
        <ActionForm action={createLoanAction} submit={t("loans.create")}>
          <label>
            {t("loans.borrower")}
            <select name="borrower" required defaultValue={sp.borrower ?? ""}>
              <option value="" disabled>
                —
              </option>
              {(borrowers ?? []).map((b: { id: string; full_name: string; mobile: string }) => (
                <option key={b.id} value={b.id}>
                  {b.full_name} ({b.mobile})
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("ltype.title")}
            <select name="loan_type" defaultValue="upfront_interest">
              <option value="upfront_interest">{t("ltype.upfront_interest")}</option>
              <option value="interest_only">{t("ltype.interest_only")}</option>
              <option value="standard">{t("ltype.standard")}</option>
            </select>
          </label>
          <ul className="muted hintlist">
            <li>
              <strong>{t("ltype.upfront_interest")}:</strong> {t("ltype.upfront_interest_hint")}
            </li>
            <li>
              <strong>{t("ltype.interest_only")}:</strong> {t("ltype.interest_only_hint")}
            </li>
            <li>
              <strong>{t("ltype.standard")}:</strong> {t("ltype.standard_hint")}
            </li>
          </ul>
          <label>
            {t("loans.number_auto")}
            <input name="loan_number" maxLength={40} placeholder="Auto" />
          </label>
          <label>
            {t("loans.principal")}
            <input name="principal" inputMode="numeric" required />
          </label>
          <label>
            {t("loans.frequency")}
            <select name="frequency" defaultValue="monthly">
              <option value="daily">{t("freq.daily")}</option>
              <option value="weekly">{t("freq.weekly")}</option>
              <option value="monthly">{t("freq.monthly")}</option>
            </select>
          </label>
          <label>
            {t("loans.installments")}
            <input name="installment_count" type="number" min={1} max={1000} required inputMode="numeric" />
          </label>
          <label>
            {t("loans.disbursed_on")}
            <input name="disbursed_on" type="date" required defaultValue={today} />
          </label>
          <label>
            {t("loans.first_due")}
            <input name="first_due_date" type="date" required />
          </label>
          <label>
            {t("loans.rate")}
            <input name="interest_rate_percent" inputMode="decimal" />
          </label>
          {method === "fixed_total" ? (
            <label>
              {t("loans.fixed_total")} ({t("ltype.standard")})
              <input name="fixed_total" inputMode="numeric" />
            </label>
          ) : null}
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
        </ActionForm>
      </div>
    </>
  );
}

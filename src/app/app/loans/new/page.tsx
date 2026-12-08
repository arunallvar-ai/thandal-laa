import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT, type Key } from "@/lib/i18n/server";
import { NewLoanForm } from "@/components/NewLoanForm";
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
    supabase.from("organization_settings").select("financial_rules_status, interest_method, rate_basis, allocation_order").eq("organization_id", active.organization_id).maybeSingle(),
  ]);
  const approved = settings?.financial_rules_status === "approved";
  const method = settings?.interest_method as string | null | undefined;
  const today = todayIst();
  const keys = [
    "loans.create", "loans.borrower", "ltype.title", "ltype.upfront_interest", "ltype.interest_only", "ltype.standard",
    "ltype.upfront_interest_hint", "ltype.interest_only_hint", "ltype.standard_hint", "loans.rules_this_loan", "loans.rules_this_loan_hint",
    "settings.interest_method", "settings.rate_basis", "loans.pay_order", "loans.principal", "loans.fixed_total", "ltype.rate_upfront",
    "ltype.rate_monthly", "loans.rate", "loans.frequency", "freq.daily", "freq.weekly", "freq.monthly", "ltype.months", "loans.installments",
    "loans.disbursed_on", "loans.first_due", "loans.number_auto", "borrowers.assigned_agent", "preview.title", "preview.interest_now",
    "preview.cash_to_give", "preview.monthly_interest", "preview.last_payment", "preview.per_instalment", "preview.total_collect",
    "preview.last_date", "method.flat", "method.monthly_flat", "method.reducing_balance", "method.fixed_total", "basis.per_term",
    "basis.per_month", "basis.per_year", "alloc.penalty", "alloc.interest", "alloc.principal",
  ] as Key[];
  const L = Object.fromEntries(keys.map((k) => [k, t(k)]));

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
      <NewLoanForm
        action={createLoanAction}
        today={today}
        defaultBorrower={sp.borrower ?? ""}
        borrowers={(borrowers ?? []) as { id: string; full_name: string; mobile: string }[]}
        agents={(agents ?? []) as { user_id: string; full_name: string | null; email: string | null }[]}
        settings={settings as { interest_method: string | null; rate_basis: string | null; allocation_order: string[] | null } | null}
        L={L}
      />
    </>
  );
}

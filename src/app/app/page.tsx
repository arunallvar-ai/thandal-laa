import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { Stat, MiniStat, Badge, Empty } from "@/components/ui";
import { formatDate, formatPaise } from "@/lib/money";
import { todayIst } from "@/lib/dates";
import { QuickCollect } from "@/components/QuickCollect";
import { collectTargetById, recordCollectionAction, searchCollectTargetsAction } from "@/app/actions/business";

export const metadata = { title: "Dashboard" };

interface LoanRow {
  id: string;
  loan_number: string;
  borrower_name: string;
  outstanding_paise: number;
  next_due_date: string | null;
  is_overdue: boolean;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ collect?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const org = active.organization_id;
  const isAdmin = active.role === "admin";

  const dash = isAdmin ? await supabase.rpc("admin_dashboard", { p_org: org }) : await supabase.rpc("agent_dashboard", { p_org: org });
  const d = (dash.data ?? {}) as Record<string, number>;

  const settings = isAdmin ? await supabase.from("organization_settings").select("financial_rules_status").eq("organization_id", org).maybeSingle() : null;
  const rulesPending = isAdmin && settings?.data?.financial_rules_status !== "approved";

  const initial = sp.collect && !active.platformOnly ? await collectTargetById(sp.collect) : null;
  const today = todayIst();
  let loansQ = supabase
    .from("loan_overview")
    .select("id, loan_number, borrower_name, outstanding_paise, next_due_date, is_overdue")
    .eq("organization_id", org)
    .eq("status", "active")
    .lte("next_due_date", today);
  if (!isAdmin) loansQ = loansQ.eq("assigned_agent_id", session.userId);
  const { data: dueLoans } = await loansQ.order("next_due_date", { ascending: true }).limit(15);

  const { data: pendingSettlements } = isAdmin
    ? await supabase
        .from("settlement_feed")
        .select("id, agent_name, agent_email, submitted_amount_paise, submitted_at")
        .eq("organization_id", org)
        .in("status", ["submitted", "under_review"])
        .order("submitted_at", { ascending: true })
        .limit(10)
    : { data: null };

  return (
    <>
      {rulesPending ? (
        <p className="msg warn">
          {t("dash.rules_pending")} <Link href="/app/settings">{t("nav.settings")}</Link>
        </p>
      ) : null}
      {dash.error ? <p className="msg error">{t("err.unknown")}</p> : null}

      {active.platformOnly ? null : (
        <QuickCollect
          key={initial?.loanId ?? "search"}
          initial={initial}
          search={searchCollectTargetsAction}
          record={recordCollectionAction}
          isAdmin={isAdmin}
          labels={{
            title: t("quick.title"),
            placeholder: t("quick.placeholder"),
            searching: t("quick.searching"),
            noMatch: t("quick.no_match"),
            error: t("err.unknown"),
            pick: t("quick.pick"),
            due: t("quick.due"),
            outstanding: t("dash.outstanding"),
            nextDue: t("loans.next_due"),
            overdue: t("loans.overdue"),
            change: t("common.change"),
            next: t("quick.next"),
          }}
          collectLabels={{
            amount: t("collect.amount"),
            method: t("collect.method"),
            reference: t("collect.reference"),
            notes: t("collect.notes"),
            submit: t("collect.submit"),
            backdate: t("collect.backdate"),
            collectedAt: t("collect.collected_at"),
            backdateReason: t("collect.backdate_reason"),
            when: t("quick.when"),
            whenAuto: t("quick.auto"),
            extra: t("collect.extra"),
            methods: {
              cash: t("method.cash"),
              upi: t("method.upi"),
              bank_transfer: t("method.bank_transfer"),
              cheque: t("method.cheque"),
              other: t("method.other"),
            },
          }}
        />
      )}

      {isAdmin ? (
        <>
          <div className="cards key">
            <Stat label={t("dash.collected_today")} value={d.collected_today_paise} money />
            <Stat label={t("dash.expected_today")} value={d.expected_today_paise} money />
            <Stat label={t("dash.overdue")} value={d.overdue_count} tone={Number(d.overdue_count) > 0 ? "danger" : undefined} />
            <Stat label={t("dash.outstanding")} value={d.outstanding_paise} money />
          </div>
          <details className="card more">
            <summary>{t("dash.more_numbers")}</summary>
            <dl className="kv">
              <MiniStat label={t("dash.borrowers")} value={d.borrowers} />
              <MiniStat label={t("dash.active_loans")} value={d.active_loans} />
              <MiniStat label={t("dash.disbursed")} value={d.principal_disbursed_paise} money />
              <MiniStat label={t("dash.penalty_outstanding")} value={d.penalty_outstanding_paise} money />
              <MiniStat label={t("dash.pending_settlements")} value={d.pending_settlements} />
              <MiniStat label={t("dash.pending_settlement_amount")} value={d.pending_settlement_paise} money />
            </dl>
          </details>
        </>
      ) : (
        <>
          <div className="cards key">
            <Stat label={t("dash.collected_today")} value={d.collected_today_paise} money />
            <Stat label={t("dash.expected_today")} value={d.expected_today_paise} money />
            <Stat label={t("dash.pending_collections")} value={d.pending_collection_count} />
          </div>
          <details className="card more">
            <summary>{t("dash.more_numbers")}</summary>
            <dl className="kv">
              <MiniStat label={t("dash.assigned_borrowers")} value={d.assigned_borrowers} />
              <MiniStat label={t("dash.unsettled")} value={d.unsettled_paise} money />
              <MiniStat label={t("dash.pending_settlement_amount")} value={d.pending_settlement_paise} money />
            </dl>
          </details>
        </>
      )}

      <div className="card">
        <div className="row between">
          <h2 className="cardtitle">{t("dash.due_list")}</h2>
          <Link href="/app/loans?due=1">{t("common.view_all")}</Link>
        </div>
        {(dueLoans ?? []).length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list duelist">
            {((dueLoans ?? []) as LoanRow[]).map((l) => (
              <li key={l.id}>
                <Link href={`/app/loans/${l.id}`} className="who">
                  <strong>{l.borrower_name}</strong>
                  <span className="muted">
                    {l.loan_number} · {formatDate(l.next_due_date)} {l.is_overdue ? <Badge tone="danger">{t("loans.overdue")}</Badge> : null}
                  </span>
                </Link>
                {active.platformOnly ? (
                  <span className="amt">{formatPaise(l.outstanding_paise)}</span>
                ) : (
                  <Link href={`/app?collect=${l.id}`} className="btn small collectbtn" scroll>
                    {t("nav.collect")}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {isAdmin ? (
        <div className="card">
          <div className="row between">
            <h2 className="cardtitle">{t("dash.settlement_queue")}</h2>
            <Link href="/app/settlements">{t("common.view_all")}</Link>
          </div>
          {(pendingSettlements ?? []).length === 0 ? (
            <Empty>{t("common.none")}</Empty>
          ) : (
            <ul className="list">
              {(pendingSettlements ?? []).map((s: { id: string; agent_name: string | null; agent_email: string | null; submitted_amount_paise: number }) => (
                <li key={s.id} className="row between">
                  <span>{s.agent_name || s.agent_email}</span>
                  <strong>{formatPaise(s.submitted_amount_paise)}</strong>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </>
  );
}

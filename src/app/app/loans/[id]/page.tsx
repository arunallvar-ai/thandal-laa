import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { ActionForm } from "@/components/ActionForm";
import { CollectForm } from "@/components/CollectForm";
import { Badge, Empty, Stat } from "@/components/ui";
import { formatDate, formatDateTime, formatPaise } from "@/lib/money";
import { todayIst } from "@/lib/dates";
import { UUID_RE } from "@/lib/action";
import { addPenaltyAction, adjustPenaltyAction, deleteLoanAction, recordCollectionAction, reverseCollectionAction, setLoanStatusAction } from "@/app/actions/business";

export const metadata = { title: "Loan" };

interface Inst {
  seq: number;
  due_date: string;
  principal_due_paise: number;
  interest_due_paise: number;
  principal_paid_paise: number;
  interest_paid_paise: number;
}

export default async function LoanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const isAdmin = active.role === "admin";

  const { data: o } = await supabase.from("loan_overview").select("*").eq("id", id).eq("organization_id", active.organization_id).maybeSingle();
  if (!o) notFound();

  const [{ data: loan }, { data: inst }, { data: cols }, { data: pens }, { data: hist }, { data: settings }, { data: allocs }] = await Promise.all([
    supabase.from("loans").select("*").eq("id", id).maybeSingle(),
    supabase.from("loan_installments").select("seq, due_date, principal_due_paise, interest_due_paise, principal_paid_paise, interest_paid_paise").eq("loan_id", id).order("seq"),
    supabase.from("collection_feed").select("id, amount_paise, method, collected_at, status, agent_name, reference, in_settlement").eq("loan_id", id).order("collected_at", { ascending: false }).limit(50),
    supabase.from("penalty_feed").select("id, amount_paise, paid_paise, waived_paise, reason, status, effective_date").eq("loan_id", id).order("effective_date", { ascending: false }),
    supabase.from("loan_status_history").select("from_status, to_status, reason, created_at").eq("loan_id", id).order("created_at", { ascending: false }),
    supabase.from("organization_settings").select("agent_can_add_penalties, financial_rules_status").eq("organization_id", active.organization_id).maybeSingle(),
    supabase.from("collection_allocations").select("collection_id, target_type, amount_paise").eq("loan_id", id),
  ]);

  const canPenalty = isAdmin || Boolean(settings?.agent_can_add_penalties);
  const isActive = o.status === "active";
  const canCollect = isActive && (isAdmin || o.assigned_agent_id === session.userId);
  const methodLabels = { cash: t("method.cash"), upi: t("method.upi"), bank_transfer: t("method.bank_transfer"), cheque: t("method.cheque"), other: t("method.other") };

  // Suggest the next unpaid instalment amount (display aid only; the database does the real allocation).
  const next = ((inst ?? []) as Inst[]).find((i) => i.principal_paid_paise + i.interest_paid_paise < i.principal_due_paise + i.interest_due_paise);
  const suggestedPaise = next ? next.principal_due_paise + next.interest_due_paise - next.principal_paid_paise - next.interest_paid_paise : 0;
  const suggested = suggestedPaise > 0 ? String(Math.round(suggestedPaise / 100)) : "";

  // Schedule progress, as on the phone app.
  const schedule = (inst ?? []) as Inst[];
  const dueOf = (i: Inst) => i.principal_due_paise + i.interest_due_paise;
  const paidOf = (i: Inst) => i.principal_paid_paise + i.interest_paid_paise;
  const paidCount = schedule.filter((i) => paidOf(i) >= dueOf(i)).length;
  const schedPct = schedule.length ? Math.round((paidCount / schedule.length) * 100) : 0;
  const today = todayIst();

  // Balance left after each posted payment: start from today's outstanding and add back what each later
  // payment paid off, newest first (same figure as the phone app).
  const paidBy = new Map<string, number>();
  for (const a of (allocs ?? []) as { collection_id: string; target_type: string; amount_paise: number }[]) {
    if (a.target_type !== "advance_credit") paidBy.set(a.collection_id, (paidBy.get(a.collection_id) ?? 0) + Number(a.amount_paise));
  }
  const balanceAfter = new Map<string, number>();
  let running = Number(o.outstanding_paise ?? 0);
  for (const c of (cols ?? []) as { id: string; status: string }[]) {
    if (c.status !== "posted") continue;
    balanceAfter.set(c.id, running);
    running += paidBy.get(c.id) ?? 0;
  }

  return (
    <>
      <div className="row between">
        <h1>
          {o.loan_number as string} <Badge tone={o.is_overdue ? "danger" : undefined}>{o.is_overdue ? t("loans.overdue") : t(`status.${o.status}` as never)}</Badge>
        </h1>
      </div>
      <p>
        <Link href={`/app/borrowers/${o.agency_borrower_id as string}`}>{o.borrower_name as string}</Link> · {o.borrower_mobile as string}
      </p>

      <div className="cards">
        <Stat label={t("loans.principal")} value={o.principal_paise} money />
        <Stat label={t("loans.total_repayable")} value={o.total_repayable_paise} money />
        <Stat label={t("dash.outstanding")} value={o.outstanding_paise} money />
        <Stat label={t("loans.penalty_due")} value={o.penalty_outstanding_paise} money />
        <Stat label={t("loans.advance_credit")} value={o.advance_balance_paise} money />
      </div>
      {loan && loan.loan_type && loan.loan_type !== "standard" ? (
        <p>
          <Badge>{t(`ltype.${loan.loan_type}` as never)}</Badge>{" "}
          {loan.loan_type === "upfront_interest"
            ? `${t("loans.upfront_taken")}: ${formatPaise(loan.upfront_interest_paise)} · ${t("loans.cash_given")}: ${formatPaise(loan.net_disbursed_paise)}`
            : null}
        </p>
      ) : null}
      {loan ? (
        <p className="muted">
          {t(`freq.${loan.frequency}` as never)} · {loan.installment_count} × · {t("loans.rate")}: {String(loan.interest_rate_percent)}% · {t(`method.${loan.interest_method}` as never)} / {t(`basis.${loan.rate_basis}` as never)} ·{" "}
          {t("loans.disbursed_on")}: {formatDate(loan.disbursed_on)}
        </p>
      ) : null}

      {canCollect ? (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{t("collect.title")}</h2>
          {settings?.financial_rules_status !== "approved" ? <p className="msg warn">{t("err.financial_rules_pending")}</p> : null}
          <CollectForm
            action={recordCollectionAction}
            loanId={id}
            suggestedAmount={suggested}
            isAdmin={isAdmin}
            labels={{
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
              methods: methodLabels,
            }}
          />
        </div>
      ) : null}

      <h2>{t("loans.schedule")}</h2>
      <div className="card">
        <p className="muted" style={{ margin: "0 0 8px" }}>
          {t("loans.schedule_summary", { paid: paidCount, total: schedule.length })}
          {next ? ` · ${t("loans.schedule_next", { amount: formatPaise(dueOf(next) - paidOf(next)), date: formatDate(next.due_date) })}` : ""}
        </p>
        <div className="progress" role="progressbar" aria-valuenow={schedPct} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${schedPct}%` }} />
        </div>
      </div>
      <div className="card tablewrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>{t("loans.due_date")}</th>
              <th className="num wide-only">{t("loans.principal_part")}</th>
              <th className="num wide-only">{t("loans.interest_part")}</th>
              <th className="num narrow-only">{t("loans.amount_due")}</th>
              <th className="num">{t("loans.paid")}</th>
            </tr>
          </thead>
          <tbody>
            {((inst ?? []) as Inst[]).map((i) => {
              const paid = i.principal_paid_paise + i.interest_paid_paise;
              const due = i.principal_due_paise + i.interest_due_paise;
              return (
                <tr key={i.seq}>
                  <td>{i.seq}</td>
                  <td className={paid < due && i.due_date < today ? "late" : undefined}>{formatDate(i.due_date)}</td>
                  <td className="num wide-only">{formatPaise(i.principal_due_paise)}</td>
                  <td className="num wide-only">{formatPaise(i.interest_due_paise)}</td>
                  <td className="num narrow-only">{formatPaise(due)}</td>
                  <td className="num">
                    {formatPaise(paid)} {paid >= due ? <Badge tone="ok">✓</Badge> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>{t("nav.collections")}</h2>
      <div className="card">
        {(cols ?? []).length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {(cols ?? []).map((c: { id: string; amount_paise: number; method: string; collected_at: string; status: string; agent_name: string | null; reference: string | null; in_settlement: boolean }) => (
              <li key={c.id}>
                <div className="row between">
                  <span>
                    <strong>{formatPaise(c.amount_paise)}</strong> · {t(`method.${c.method}` as never)} {c.status === "reversed" ? <Badge tone="danger">{t("collections.reversed_badge")}</Badge> : null}
                    <div className="muted">
                      {formatDateTime(c.collected_at)} · {c.agent_name ?? "—"}
                      {c.reference ? ` · ${c.reference}` : ""}
                    </div>
                    {balanceAfter.has(c.id) ? <div className="balance-after">{t("collections.balance_after", { amount: formatPaise(balanceAfter.get(c.id) ?? 0) })}</div> : null}
                  </span>
                  {isAdmin && c.status === "posted" ? (
                    <details>
                      <summary>{t("del.payment")}</summary>
                      <p className="muted">{t("del.payment_hint")}</p>
                      <ActionForm action={reverseCollectionAction} submit={t("del.payment")} variant="danger">
                        <input type="hidden" name="collection" value={c.id} />
                        <label>
                          {t("common.reason")}
                          <input name="reason" required minLength={3} maxLength={200} />
                        </label>
                        {c.in_settlement ? <p className="msg warn">{t("err.collection_in_settlement")}</p> : null}
                      </ActionForm>
                    </details>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <h2>{t("nav.penalties")}</h2>
      <div className="card">
        {(pens ?? []).length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {(pens ?? []).map((p: { id: string; amount_paise: number; paid_paise: number; waived_paise: number; reason: string; status: string; effective_date: string }) => (
              <li key={p.id}>
                <div className="row between">
                  <span>
                    <strong>{formatPaise(p.amount_paise)}</strong> <Badge>{t(`pstatus.${p.status}` as never)}</Badge>
                    <div className="muted">
                      {formatDate(p.effective_date)} · {p.reason} · {t("loans.paid")}: {formatPaise(p.paid_paise)}
                      {p.waived_paise > 0 ? ` · ${t("penalties.waived")}: ${formatPaise(p.waived_paise)}` : ""}
                    </div>
                  </span>
                  {isAdmin && (p.status === "pending" || p.status === "partially_paid") ? (
                    <details>
                      <summary>{t("common.adjust")}</summary>
                      <ActionForm action={adjustPenaltyAction} submit={t("common.save")}>
                        <input type="hidden" name="penalty" value={p.id} />
                        <label>
                          {t("common.action")}
                          <select name="action" defaultValue="waive">
                            <option value="waive">{t("penalties.waive")}</option>
                            <option value="reverse">{t("penalties.reverse")}</option>
                          </select>
                        </label>
                        <label>
                          {t("common.reason")}
                          <input name="reason" required minLength={3} maxLength={200} />
                        </label>
                      </ActionForm>
                    </details>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        {canPenalty && isActive ? (
          <details style={{ marginTop: 10 }}>
            <summary>+ {t("penalties.add")}</summary>
            <ActionForm action={addPenaltyAction} submit={t("penalties.add")} resetOnSuccess>
              <input type="hidden" name="loan" value={id} />
              <label>
                {t("collect.amount")}
                <input name="amount" inputMode="numeric" required />
              </label>
              <label>
                {t("common.reason")}
                <input name="reason" required minLength={3} maxLength={200} />
              </label>
              <label>
                {t("penalties.effective")}
                <input name="effective_date" type="date" />
              </label>
            </ActionForm>
          </details>
        ) : null}
      </div>

      {isAdmin ? (
        <details className="card">
          <summary>{t("loans.change_status")}</summary>
          <ActionForm action={setLoanStatusAction} submit={t("common.save")}>
            <input type="hidden" name="loan" value={id} />
            <label>
              {t("common.status")}
              <select name="to" defaultValue={o.status as string}>
                <option value="active">{t("status.active")}</option>
                <option value="closed">{t("status.closed")}</option>
                <option value="cancelled">{t("status.cancelled")}</option>
                <option value="written_off">{t("status.written_off")}</option>
              </select>
            </label>
            <label>
              {t("common.reason")}
              <input name="reason" required minLength={3} maxLength={200} />
            </label>
            <label className="check">
              <input type="checkbox" name="authorize_balance" />
              <span>{t("loans.authorize_balance")}</span>
            </label>
          </ActionForm>
          {(hist ?? []).length > 0 ? (
            <ul className="list">
              {(hist ?? []).map((h: { from_status: string | null; to_status: string; reason: string | null; created_at: string }, idx: number) => (
                <li key={idx} className="muted">
                  {formatDateTime(h.created_at)} · {h.from_status ? `${t(`status.${h.from_status}` as never)} → ` : ""}
                  {t(`status.${h.to_status}` as never)} {h.reason ? `· ${h.reason}` : ""}
                </li>
              ))}
            </ul>
          ) : null}
        </details>
      ) : null}
      {isAdmin && !active.platformOnly ? (
        <details className="card danger-zone">
          <summary>{t("del.loan")}</summary>
          <p className="muted">{t("del.loan_hint")}</p>
          <ActionForm action={deleteLoanAction} submit={t("del.loan")} variant="danger">
            <input type="hidden" name="loan" value={id} />
            <label>
              {t("common.reason")}
              <input name="reason" required minLength={3} maxLength={200} />
            </label>
          </ActionForm>
        </details>
      ) : null}
    </>
  );
}

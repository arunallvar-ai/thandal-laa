import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { Badge, Empty, Stat } from "@/components/ui";
import { formatDate, formatDateTime, formatPaise } from "@/lib/money";
import { UUID_RE } from "@/lib/action";

export const metadata = { title: "Loan" };

interface Inst {
  seq: number;
  due_date: string;
  principal_due_paise: number;
  interest_due_paise: number;
  principal_paid_paise: number;
  interest_paid_paise: number;
}

/** Read-only borrower view. There is deliberately no payment or receipt feature here (not in release 1). */
export default async function MyLoanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const session = await getSession();
  if (!session) return null;
  const { t } = await getT();
  const supabase = await createClient();

  const { data: o } = await supabase.from("loan_overview").select("*").eq("id", id).maybeSingle();
  if (!o) notFound();
  const [{ data: inst }, { data: cols }, { data: pens }] = await Promise.all([
    supabase.from("loan_installments").select("seq, due_date, principal_due_paise, interest_due_paise, principal_paid_paise, interest_paid_paise").eq("loan_id", id).order("seq"),
    supabase.from("collection_feed").select("id, amount_paise, method, collected_at, status").eq("loan_id", id).order("collected_at", { ascending: false }).limit(50),
    supabase.from("penalty_feed").select("id, amount_paise, paid_paise, waived_paise, reason, status, effective_date").eq("loan_id", id).order("effective_date", { ascending: false }),
  ]);

  return (
    <>
      <h1>
        {o.loan_number as string} <Badge tone={o.is_overdue ? "danger" : undefined}>{o.is_overdue ? t("loans.overdue") : t(`status.${o.status}` as never)}</Badge>
      </h1>
      <div className="cards">
        <Stat label={t("loans.principal")} value={o.principal_paise} money />
        <Stat label={t("loans.total_repayable")} value={o.total_repayable_paise} money />
        <Stat label={t("dash.outstanding")} value={o.outstanding_paise} money />
        <Stat label={t("loans.penalty_due")} value={o.penalty_outstanding_paise} money />
      </div>

      <h2>{t("loans.schedule")}</h2>
      <div className="card tablewrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>{t("loans.due_date")}</th>
              <th className="num">{t("loans.amount_due")}</th>
              <th className="num">{t("loans.paid")}</th>
            </tr>
          </thead>
          <tbody>
            {((inst ?? []) as Inst[]).map((i) => {
              const due = i.principal_due_paise + i.interest_due_paise;
              const paid = i.principal_paid_paise + i.interest_paid_paise;
              return (
                <tr key={i.seq}>
                  <td>{i.seq}</td>
                  <td>{formatDate(i.due_date)}</td>
                  <td className="num">{formatPaise(due)}</td>
                  <td className="num">
                    {formatPaise(paid)} {paid >= due ? <Badge tone="ok">✓</Badge> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>{t("me.payment_history")}</h2>
      <div className="card">
        {(cols ?? []).length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {(cols ?? []).map((c: { id: string; amount_paise: number; method: string; collected_at: string; status: string }) => (
              <li key={c.id} className="row between">
                <span>
                  {formatDateTime(c.collected_at)} · {t(`method.${c.method}` as never)} {c.status === "reversed" ? <Badge tone="danger">{t("collections.reversed_badge")}</Badge> : null}
                </span>
                <strong>{formatPaise(c.amount_paise)}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>

      {(pens ?? []).length > 0 ? (
        <>
          <h2>{t("nav.penalties")}</h2>
          <div className="card">
            <ul className="list">
              {(pens ?? []).map((p: { id: string; amount_paise: number; paid_paise: number; waived_paise: number; reason: string; status: string; effective_date: string }) => (
                <li key={p.id}>
                  <div className="row between">
                    <span>
                      {formatDate(p.effective_date)} · {p.reason}
                    </span>
                    <strong>{formatPaise(p.amount_paise)}</strong>
                  </div>
                  <Badge>{t(`pstatus.${p.status}` as never)}</Badge>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : null}
    </>
  );
}

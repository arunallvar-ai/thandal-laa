import { createClient } from "@/lib/supabase/server";
import { getSession, signedUrl } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { ActionForm } from "@/components/ActionForm";
import { SettlementForm } from "@/components/SettlementForm";
import { Badge, Empty } from "@/components/ui";
import { formatDateTime, formatPaise } from "@/lib/money";
import { reviewSettlementAction, deleteSettlementAction, submitSettlementAction } from "@/app/actions/business";

export const metadata = { title: "Settlements" };

interface SettlementRow {
  id: string;
  agent_id: string;
  agent_name: string | null;
  agent_email: string | null;
  submitted_amount_paise: number;
  expected_amount_paise: number;
  accepted_amount_paise: number | null;
  method: string;
  reference: string | null;
  remarks: string | null;
  status: string;
  submitted_at: string;
  review_reason: string | null;
  item_count: number;
}

export default async function SettlementsPage() {
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const isAdmin = active.role === "admin";
  const org = active.organization_id;

  let q = supabase
    .from("settlement_feed")
    .select("id, agent_id, agent_name, agent_email, submitted_amount_paise, expected_amount_paise, accepted_amount_paise, method, reference, remarks, status, submitted_at, review_reason, item_count")
    .eq("organization_id", org);
  if (!isAdmin) q = q.eq("agent_id", session.userId);
  const { data: rows } = await q.order("submitted_at", { ascending: false }).limit(50);
  const list = (rows ?? []) as SettlementRow[];

  const methods = { cash: t("method.cash"), upi: t("method.upi"), bank_transfer: t("method.bank_transfer"), cheque: t("method.cheque"), other: t("method.other") };

  // Admin: evidence links (private bucket, short-lived signed URLs).
  const evidence: Record<string, string | null> = {};
  if (isAdmin && list.length > 0) {
    const { data: ev } = await supabase.from("agent_settlements").select("id, evidence_path").in("id", list.map((s) => s.id));
    const evRows = (ev ?? []) as { id: string; evidence_path: string | null }[];
    const urls = await Promise.all(evRows.map((e) => signedUrl("settlement-evidence", e.evidence_path)));
    evRows.forEach((e, i) => (evidence[e.id] = urls[i]));
  }

  let items: { id: string; label: string; amount_paise: number }[] = [];
  if (!isAdmin) {
    const { data: unsettled } = await supabase
      .from("collection_feed")
      .select("id, amount_paise, loan_number, borrower_name, collected_at")
      .eq("organization_id", org)
      .eq("recorded_by", session.userId)
      .eq("status", "posted")
      .eq("in_settlement", false)
      .order("collected_at", { ascending: true })
      .limit(200);
    items = (unsettled ?? []).map((c: { id: string; amount_paise: number; loan_number: string; borrower_name: string; collected_at: string }) => ({
      id: c.id,
      amount_paise: c.amount_paise,
      label: `${formatDateTime(c.collected_at)} · ${c.borrower_name} · ${c.loan_number}`,
    }));
  }

  const tone = (s: string) => (s === "accepted" ? "ok" : s === "rejected" ? "danger" : s === "partially_accepted" ? "warn" : undefined);

  return (
    <>
      <h1>{t("nav.settlements")}</h1>

      {!isAdmin ? (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{t("settlements.submit_title")}</h2>
          <p className="muted">{t("settlements.hint")}</p>
          <SettlementForm
            action={submitSettlementAction}
            orgId={org}
            items={items}
            labels={{
              pick: t("settlements.pick"),
              total: t("settlements.selected_total"),
              amount: t("settlements.amount"),
              method: t("collect.method"),
              reference: t("collect.reference"),
              remarks: t("settlements.remarks"),
              evidence: t("settlements.evidence"),
              uploaded: t("upload.done"),
              uploadError: t("upload.error"),
              submit: t("settlements.submit"),
              none: t("settlements.nothing_to_settle"),
              methods,
            }}
          />
        </div>
      ) : null}

      <h2>{t("settlements.history")}</h2>
      <div className="card">
        {list.length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {list.map((s) => {
              const open = s.status === "submitted" || s.status === "under_review";
              const diff = s.submitted_amount_paise !== s.expected_amount_paise;
              return (
                <li key={s.id}>
                  <div className="row between">
                    <strong>{isAdmin ? s.agent_name || s.agent_email : formatDateTime(s.submitted_at)}</strong>
                    <Badge tone={tone(s.status)}>{t(`sstatus.${s.status}` as never)}</Badge>
                  </div>
                  <div>
                    {t("settlements.submitted_amount")}: <strong>{formatPaise(s.submitted_amount_paise)}</strong> · {t("settlements.expected")}: {formatPaise(s.expected_amount_paise)}{" "}
                    {diff ? <Badge tone="warn">{t("settlements.discrepancy")}</Badge> : null}
                  </div>
                  <div className="muted">
                    {formatDateTime(s.submitted_at)} · {t(`method.${s.method}` as never)} · {s.item_count} × {t("nav.collections")}
                    {s.reference ? ` · ${s.reference}` : ""}
                    {s.remarks ? ` · ${s.remarks}` : ""}
                  </div>
                  {s.accepted_amount_paise !== null ? (
                    <div>
                      {t("settlements.accepted_amount")}: {formatPaise(s.accepted_amount_paise)}
                    </div>
                  ) : null}
                  {s.review_reason ? <div className="muted">{s.review_reason}</div> : null}
                  {isAdmin && evidence[s.id] ? (
                    <div>
                      <a href={evidence[s.id] as string} target="_blank" rel="noopener noreferrer">
                        {t("settlements.view_evidence")}
                      </a>
                    </div>
                  ) : null}
                  {isAdmin && open ? (
                    <details>
                      <summary>{t("settlements.review")}</summary>
                      {s.agent_id === session.userId ? <p className="msg warn">{t("err.self_review_forbidden")}</p> : null}
                      <ActionForm action={reviewSettlementAction} submit={t("common.save")}>
                        <input type="hidden" name="settlement" value={s.id} />
                        <label>
                          {t("settlements.decision")}
                          <select name="decision" defaultValue="accepted">
                            <option value="under_review">{t("sstatus.under_review")}</option>
                            <option value="accepted">{t("sstatus.accepted")}</option>
                            <option value="partially_accepted">{t("sstatus.partially_accepted")}</option>
                            <option value="rejected">{t("sstatus.rejected")}</option>
                          </select>
                        </label>
                        <label>
                          {t("settlements.accepted_amount")} ({t("settlements.only_partial")})
                          <input name="accepted_amount" inputMode="numeric" />
                        </label>
                        <label>
                          {t("common.reason")}
                          <input name="reason" maxLength={300} />
                        </label>
                      </ActionForm>
                    </details>
                  ) : null}
                  {isAdmin && open && !active.platformOnly ? (
                    <details className="danger-zone">
                      <summary>{t("del.settlement")}</summary>
                      <p className="muted">{t("del.settlement_hint")}</p>
                      <ActionForm action={deleteSettlementAction} submit={t("del.settlement")} variant="danger">
                        <input type="hidden" name="settlement" value={s.id} />
                        <label>
                          {t("common.reason")}
                          <input name="reason" required minLength={3} maxLength={200} />
                        </label>
                      </ActionForm>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

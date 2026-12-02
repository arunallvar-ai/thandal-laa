import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession, signedUrl } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { ActionForm } from "@/components/ActionForm";
import { Badge, Empty } from "@/components/ui";
import { formatDate, formatDateTime, formatPaise } from "@/lib/money";
import { UUID_RE } from "@/lib/action";
import { recordAttemptAction, updateBorrowerAction } from "@/app/actions/business";

export const metadata = { title: "Borrower" };

interface LoanRow {
  id: string;
  loan_number: string;
  status: string;
  outstanding_paise: number;
  next_due_date: string | null;
  is_overdue: boolean;
}

export default async function BorrowerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const isAdmin = active.role === "admin";

  const { data: b } = await supabase.from("agency_borrowers").select("*").eq("id", id).eq("organization_id", active.organization_id).maybeSingle();
  if (!b) notFound();

  const [{ data: loans }, { data: attempts }, { data: link }, { data: agents }, photo] = await Promise.all([
    supabase.from("loan_overview").select("id, loan_number, status, outstanding_paise, next_due_date, is_overdue").eq("agency_borrower_id", id).order("disbursed_on", { ascending: false }),
    supabase.from("collection_attempts").select("id, outcome, promised_date, note, attempted_at").eq("agency_borrower_id", id).order("attempted_at", { ascending: false }).limit(10),
    supabase.from("borrower_agency_links").select("status").eq("agency_borrower_id", id).maybeSingle(),
    isAdmin
      ? supabase.from("member_directory").select("user_id, full_name, email").eq("organization_id", active.organization_id).eq("role", "agent").eq("status", "active")
      : Promise.resolve({ data: null }),
    signedUrl("borrower-photos", b.photo_path as string | null),
  ]);

  const mapUrl = b.latitude !== null && b.longitude !== null ? `https://www.google.com/maps?q=${b.latitude},${b.longitude}` : null;
  const outcomes = ["not_home", "refused", "promised", "no_cash", "other"] as const;

  return (
    <>
      <div className="row between">
        <h1>{b.full_name as string}</h1>
        {b.status !== "active" ? <Badge tone="warn">{t("common.inactive")}</Badge> : null}
      </div>

      <div className="card row" style={{ alignItems: "flex-start" }}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="photo" src={photo} alt="" />
        ) : null}
        <div>
          <div>{b.mobile as string}</div>
          <div className="muted">{[b.house, b.street, b.village].filter(Boolean).join(", ") || "—"}</div>
          {b.referred_by_text ? (
            <div className="muted">
              {t("borrowers.referred_by")}: {b.referred_by_text as string}
            </div>
          ) : null}
          {mapUrl ? (
            <div>
              <a href={mapUrl} target="_blank" rel="noopener noreferrer">
                {t("borrowers.open_map")}
              </a>{" "}
              <span className="muted">({formatDateTime(b.gps_captured_at as string)})</span>
            </div>
          ) : (
            <div className="muted">{t("borrowers.no_gps")}</div>
          )}
          <div className="muted">
            {t("borrowers.portal_link")}: {link ? <Badge tone={link.status === "approved" ? "ok" : "warn"}>{t(`link.${link.status}` as never)}</Badge> : t("borrowers.not_linked")}
          </div>
        </div>
      </div>

      <div className="row between">
        <h2>{t("nav.loans")}</h2>
        {isAdmin ? (
          <Link className="btn secondary" href={`/app/loans/new?borrower=${id}`}>
            + {t("loans.new")}
          </Link>
        ) : null}
      </div>
      <div className="card">
        {(loans ?? []).length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {((loans ?? []) as LoanRow[]).map((l) => (
              <li key={l.id} className="row between">
                <Link href={`/app/loans/${l.id}`}>
                  <strong>{l.loan_number}</strong>
                  <div className="muted">
                    {t(`status.${l.status}` as never)} · {t("loans.next_due")}: {formatDate(l.next_due_date)}
                  </div>
                </Link>
                <span>
                  {formatPaise(l.outstanding_paise)} {l.is_overdue ? <Badge tone="danger">{t("loans.overdue")}</Badge> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <h2>{t("attempts.title")}</h2>
      <div className="card">
        <ActionForm action={recordAttemptAction} submit={t("attempts.record")} resetOnSuccess>
          <input type="hidden" name="borrower" value={id} />
          <label>
            {t("attempts.outcome")}
            <select name="outcome" defaultValue="not_home">
              {outcomes.map((o) => (
                <option key={o} value={o}>
                  {t(`attempts.${o}` as never)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("attempts.promised_date")}
            <input type="date" name="promised_date" />
          </label>
          <label>
            {t("attempts.note")}
            <input name="note" maxLength={300} />
          </label>
        </ActionForm>
        {(attempts ?? []).length > 0 ? (
          <ul className="list" style={{ marginTop: 12 }}>
            {(attempts ?? []).map((a: { id: string; outcome: string; promised_date: string | null; note: string | null; attempted_at: string }) => (
              <li key={a.id}>
                <strong>{t(`attempts.${a.outcome}` as never)}</strong> · {formatDateTime(a.attempted_at)}
                {a.promised_date ? ` · ${t("attempts.promised_date")}: ${formatDate(a.promised_date)}` : ""}
                {a.note ? <div className="muted">{a.note}</div> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {isAdmin ? (
        <details className="card">
          <summary>{t("common.edit")}</summary>
          <ActionForm action={updateBorrowerAction} submit={t("common.save")}>
            <input type="hidden" name="borrower" value={id} />
            <label>
              {t("borrowers.full_name")}
              <input name="full_name" defaultValue={b.full_name as string} required minLength={2} />
            </label>
            <label>
              {t("borrowers.house")}
              <input name="house" defaultValue={(b.house as string) ?? ""} />
            </label>
            <label>
              {t("borrowers.street")}
              <input name="street" defaultValue={(b.street as string) ?? ""} />
            </label>
            <label>
              {t("borrowers.village")}
              <input name="village" defaultValue={(b.village as string) ?? ""} />
            </label>
            <label>
              {t("borrowers.referred_by")}
              <input name="referred_by_text" defaultValue={(b.referred_by_text as string) ?? ""} />
            </label>
            <label>
              {t("borrowers.assigned_agent")}
              <select name="assigned_agent_id" defaultValue={(b.assigned_agent_id as string) ?? ""}>
                <option value="">—</option>
                {(agents ?? []).map((a: { user_id: string; full_name: string | null; email: string | null }) => (
                  <option key={a.user_id} value={a.user_id}>
                    {a.full_name || a.email}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("common.status")}
              <select name="status" defaultValue={b.status as string}>
                <option value="active">{t("common.active")}</option>
                <option value="inactive">{t("common.inactive")}</option>
              </select>
            </label>
          </ActionForm>
        </details>
      ) : null}
    </>
  );
}

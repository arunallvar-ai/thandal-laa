import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession, signedUrl } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { ActionForm } from "@/components/ActionForm";
import { Badge, Empty, Stat } from "@/components/ui";
import { formatDate, formatDateTime, formatPaise } from "@/lib/money";
import { UUID_RE } from "@/lib/action";
import { deleteBorrowerAction, recordAttemptAction, updateBorrowerAction } from "@/app/actions/business";
import { FileUploadField } from "@/components/FileUploadField";

export const metadata = { title: "Borrower" };

interface LoanRow {
  id: string;
  loan_number: string;
  status: string;
  principal_paise: number;
  installments_paid_paise: number;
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

  const [{ data: loans }, { data: attempts }, { data: link }, { data: agents }, photo, proof] = await Promise.all([
    supabase.from("loan_overview").select("id, loan_number, status, principal_paise, installments_paid_paise, outstanding_paise, next_due_date, is_overdue").eq("agency_borrower_id", id).order("disbursed_on", { ascending: false }),
    supabase.from("collection_attempts").select("id, outcome, promised_date, note, attempted_at").eq("agency_borrower_id", id).order("attempted_at", { ascending: false }).limit(10),
    supabase.from("borrower_agency_links").select("status").eq("agency_borrower_id", id).maybeSingle(),
    isAdmin
      ? supabase.from("member_directory").select("user_id, full_name, email").eq("organization_id", active.organization_id).eq("role", "agent").eq("status", "active")
      : Promise.resolve({ data: null }),
    signedUrl("borrower-photos", b.photo_path as string | null),
    signedUrl("borrower-photos", b.id_proof_path as string | null),
  ]);
  const loanRows = (loans ?? []) as LoanRow[];
  const mobile = String(b.mobile ?? "");
  const digits = mobile.replace(/\D/g, "");
  const directionsUrl = b.latitude !== null && b.longitude !== null ? `https://www.google.com/maps/dir/?api=1&destination=${b.latitude},${b.longitude}` : null;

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
          <div className="contact-actions">
            <a className="btn secondary" href={`tel:${mobile}`}>
              {t("m.call")}
            </a>
            <a className="btn secondary" href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>
            {directionsUrl ? (
              <a className="btn secondary" href={directionsUrl} target="_blank" rel="noopener noreferrer">
                {t("m.directions")}
              </a>
            ) : null}
          </div>
        </div>
      </div>

      <h2>{t("borrowers.documents")}</h2>
      <div className="card docs">
        <figure>
          {photo ? (
            <a href={photo} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo} alt={t("borrowers.person_photo")} />
            </a>
          ) : (
            <div className="nodoc muted">—</div>
          )}
          <figcaption className="muted">{t("borrowers.person_photo")}</figcaption>
        </figure>
        <figure>
          {proof ? (
            <a href={proof} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={proof} alt={t("borrowers.id_proof")} />
            </a>
          ) : (
            <div className="nodoc muted">—</div>
          )}
          <figcaption className="muted">{b.id_proof_type ? t(`proof.${b.id_proof_type}` as never) : t("borrowers.id_proof")}</figcaption>
        </figure>
      </div>

      <div className="row between">
        <h2>{t("nav.loans")}</h2>
        {isAdmin ? (
          <Link className="btn secondary" href={`/app/loans/new?borrower=${id}`}>
            + {t("loans.new")}
          </Link>
        ) : null}
      </div>
      {loanRows.length > 0 ? (
        <div className="cards">
          <Stat label={t("bsum.loans")} value={loanRows.length} />
          <Stat label={t("bsum.given")} value={loanRows.reduce((a, l) => a + Number(l.principal_paise), 0)} money />
          <Stat label={t("bsum.paid")} value={loanRows.reduce((a, l) => a + Number(l.installments_paid_paise), 0)} money />
          <Stat label={t("bsum.outstanding")} value={loanRows.filter((l) => l.status === "active").reduce((a, l) => a + Number(l.outstanding_paise), 0)} money />
        </div>
      ) : null}
      <div className="card">
        {loanRows.length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {loanRows.map((l) => (
              <li key={l.id} className="row between">
                <Link href={`/app/loans/${l.id}`}>
                  <strong>{l.loan_number}</strong>
                  <div className="muted">
                    {t(`status.${l.status}` as never)} · {t("loans.next_due")}: {formatDate(l.next_due_date)}
                  </div>
                  <div className="muted">
                    {t("bsum.given")} {formatPaise(l.principal_paise)} · {t("bsum.paid")} {formatPaise(l.installments_paid_paise)}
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
            <FileUploadField
              name="photo_path"
              bucket="borrower-photos"
              orgId={active.organization_id}
              label={t("borrowers.person_photo")}
              uploadedLabel={t("upload.done")}
              errorLabel={t("upload.error")}
              capture
            />
            <label>
              {t("borrowers.id_proof_type")}
              <select name="id_proof_type" defaultValue={(b.id_proof_type as string) || "aadhaar"}>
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
            {b.id_proof_path ? <input type="hidden" name="has_id_proof" value="1" /> : null}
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
      {isAdmin && !active.platformOnly ? (
        <details className="card danger-zone">
          <summary>{t("del.borrower")}</summary>
          <p className="muted">{t("del.borrower_hint")}</p>
          <ActionForm action={deleteBorrowerAction} submit={t("del.borrower")} variant="danger">
            <input type="hidden" name="borrower" value={id} />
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

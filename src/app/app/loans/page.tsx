import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { cleanSearch, pageOf, PAGE_SIZE, todayIst } from "@/lib/dates";
import { formatDate, formatPaise } from "@/lib/money";
import { Badge, Empty, Pager } from "@/components/ui";

export const metadata = { title: "Loans" };

interface Row {
  id: string;
  loan_number: string;
  borrower_name: string;
  borrower_mobile: string;
  status: string;
  outstanding_paise: number;
  next_due_date: string | null;
  is_overdue: boolean;
}

const STATUSES = ["active", "closed", "cancelled", "written_off"];

export default async function LoansPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; status?: string; due?: string; overdue?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const isAdmin = active.role === "admin";
  const q = cleanSearch(sp.q);
  const page = pageOf(sp.page);
  const from = (page - 1) * PAGE_SIZE;
  const due = sp.due === "1";
  const overdue = sp.overdue === "1";
  const status = STATUSES.includes(sp.status ?? "") ? (sp.status as string) : due || overdue ? "active" : "";

  let query = supabase
    .from("loan_overview")
    .select("id, loan_number, borrower_name, borrower_mobile, status, outstanding_paise, next_due_date, is_overdue")
    .eq("organization_id", active.organization_id);
  if (!isAdmin) query = query.eq("assigned_agent_id", session.userId);
  if (status) query = query.eq("status", status);
  if (due) query = query.lte("next_due_date", todayIst());
  if (overdue) query = query.eq("is_overdue", true);
  if (q) query = query.or(`borrower_name.ilike.%${q}%,loan_number.ilike.%${q}%,borrower_mobile.ilike.%${q}%`);
  const { data, error } = await query.order("next_due_date", { ascending: true, nullsFirst: false }).range(from, from + PAGE_SIZE);
  const rows = ((data ?? []) as Row[]).slice(0, PAGE_SIZE);
  const hasNext = (data ?? []).length > PAGE_SIZE;

  const keep: Record<string, string> = {};
  if (q) keep.q = q;
  if (sp.status) keep.status = sp.status;
  if (due) keep.due = "1";
  if (overdue) keep.overdue = "1";

  return (
    <>
      <div className="row between">
        <h1>{due ? t("nav.collect") : t("nav.loans")}</h1>
        {isAdmin ? (
          <Link className="btn" href="/app/loans/new">
            + {t("loans.new")}
          </Link>
        ) : null}
      </div>
      <div className="row" style={{ marginBottom: 8 }}>
        <Link href="/app/loans?due=1" className={`btn ${due ? "" : "secondary"}`}>
          {t("loans.filter_due")}
        </Link>
        <Link href="/app/loans?overdue=1" className={`btn ${overdue ? "" : "secondary"}`}>
          {t("loans.filter_overdue")}
        </Link>
        <Link href="/app/loans" className={`btn ${!due && !overdue ? "" : "secondary"}`}>
          {t("loans.filter_all")}
        </Link>
      </div>
      <form className="row" method="get">
        {due ? <input type="hidden" name="due" value="1" /> : null}
        {overdue ? <input type="hidden" name="overdue" value="1" /> : null}
        <input name="q" defaultValue={q} placeholder={t("common.search_name_mobile")} style={{ flex: 1 }} />
        <select name="status" defaultValue={sp.status ?? ""} style={{ width: "auto" }}>
          <option value="">{t("common.all")}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}` as never)}
            </option>
          ))}
        </select>
        <button className="btn secondary">{t("common.search")}</button>
      </form>
      {error ? <p className="msg error">{t("err.unknown")}</p> : null}
      <div className="card" style={{ marginTop: 12 }}>
        {rows.length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {rows.map((l) => (
              <li key={l.id}>
                <Link href={`/app/loans/${l.id}`} className="row between" style={{ textDecoration: "none", color: "inherit" }}>
                  <span>
                    <strong>{l.borrower_name}</strong> · {l.loan_number}
                    <div className="muted">
                      {l.borrower_mobile} · {t("loans.next_due")}: {formatDate(l.next_due_date)}
                    </div>
                  </span>
                  <span style={{ textAlign: "right" }}>
                    <div className="amt">{formatPaise(l.outstanding_paise)}</div>
                    {l.is_overdue ? <Badge tone="danger">{t("loans.overdue")}</Badge> : <Badge>{t(`status.${l.status}` as never)}</Badge>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Pager base="/app/loans" page={page} hasNext={hasNext} prev={t("common.prev")} next={t("common.next")} params={keep} />
    </>
  );
}

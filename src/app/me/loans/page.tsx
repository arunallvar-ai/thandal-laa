import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { Badge, Empty } from "@/components/ui";
import { formatDate, formatPaise } from "@/lib/money";

export const metadata = { title: "My loans" };

interface Row {
  id: string;
  loan_number: string;
  status: string;
  outstanding_paise: number;
  next_due_date: string | null;
  is_overdue: boolean;
  organization_id: string;
}

export default async function MyLoansPage() {
  const session = await getSession();
  if (!session) return null;
  const { t } = await getT();
  const supabase = await createClient();
  // Borrowers see only loans of agencies they approved; RLS enforces this regardless of the query.
  const [{ data }, { data: orgs }] = await Promise.all([
    supabase.from("loan_overview").select("id, loan_number, status, outstanding_paise, next_due_date, is_overdue, organization_id").order("disbursed_on", { ascending: false }),
    supabase.from("organizations").select("id, name"),
  ]);
  const names = new Map<string, string>(((orgs ?? []) as { id: string; name: string }[]).map((o) => [o.id, o.name]));

  return (
    <>
      <h1>{t("nav.loans")}</h1>
      <div className="card">
        {(data ?? []).length === 0 ? (
          <Empty>{t("me.no_loans")}</Empty>
        ) : (
          <ul className="list">
            {((data ?? []) as Row[]).map((l) => (
              <li key={l.id}>
                <Link href={`/me/loans/${l.id}`} className="row between" style={{ textDecoration: "none", color: "inherit" }}>
                  <span>
                    <strong>{l.loan_number}</strong>
                    <div className="muted">
                      {names.get(l.organization_id) ?? "—"} · {t("loans.next_due")}: {formatDate(l.next_due_date)}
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
    </>
  );
}

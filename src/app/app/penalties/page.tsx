import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { pageOf, PAGE_SIZE } from "@/lib/dates";
import { formatDate, formatPaise } from "@/lib/money";
import { Badge, Empty, Pager } from "@/components/ui";

export const metadata = { title: "Penalties" };

interface Row {
  id: string;
  loan_id: string;
  loan_number: string;
  borrower_name: string;
  amount_paise: number;
  paid_paise: number;
  waived_paise: number;
  reason: string;
  status: string;
  effective_date: string;
}

export default async function PenaltiesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const page = pageOf(sp.page);
  const from = (page - 1) * PAGE_SIZE;

  const { data, error } = await supabase
    .from("penalty_feed")
    .select("id, loan_id, loan_number, borrower_name, amount_paise, paid_paise, waived_paise, reason, status, effective_date")
    .eq("organization_id", active.organization_id)
    .order("effective_date", { ascending: false })
    .range(from, from + PAGE_SIZE);
  const rows = ((data ?? []) as Row[]).slice(0, PAGE_SIZE);

  return (
    <>
      <h1>{t("nav.penalties")}</h1>
      <p className="muted">{t("penalties.hint")}</p>
      {error ? <p className="msg error">{t("err.unknown")}</p> : null}
      <div className="card">
        {rows.length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {rows.map((p) => (
              <li key={p.id}>
                <div className="row between">
                  <Link href={`/app/loans/${p.loan_id}`}>
                    <strong>{p.borrower_name}</strong> · {p.loan_number}
                  </Link>
                  <strong>{formatPaise(p.amount_paise)}</strong>
                </div>
                <div className="muted">
                  {formatDate(p.effective_date)} · {p.reason} · <Badge>{t(`pstatus.${p.status}` as never)}</Badge> · {t("loans.paid")}: {formatPaise(p.paid_paise)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Pager base="/app/penalties" page={page} hasNext={(data ?? []).length > PAGE_SIZE} prev={t("common.prev")} next={t("common.next")} />
    </>
  );
}

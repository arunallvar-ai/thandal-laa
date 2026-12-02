import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { pageOf, PAGE_SIZE } from "@/lib/dates";
import { formatDateTime, formatPaise } from "@/lib/money";
import { Badge, Empty, Pager } from "@/components/ui";

export const metadata = { title: "Collections" };

interface Row {
  id: string;
  loan_id: string;
  loan_number: string;
  borrower_name: string;
  agent_name: string | null;
  amount_paise: number;
  method: string;
  collected_at: string;
  status: string;
  recorded_role: string;
}

export default async function CollectionsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const page = pageOf(sp.page);
  const from = (page - 1) * PAGE_SIZE;

  let q = supabase
    .from("collection_feed")
    .select("id, loan_id, loan_number, borrower_name, agent_name, amount_paise, method, collected_at, status, recorded_role")
    .eq("organization_id", active.organization_id);
  if (active.role !== "admin") q = q.eq("recorded_by", session.userId);
  const { data, error } = await q.order("collected_at", { ascending: false }).range(from, from + PAGE_SIZE);
  const rows = ((data ?? []) as Row[]).slice(0, PAGE_SIZE);

  return (
    <>
      <h1>{t("nav.collections")}</h1>
      {error ? <p className="msg error">{t("err.unknown")}</p> : null}
      <div className="card">
        {rows.length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {rows.map((c) => (
              <li key={c.id}>
                <div className="row between">
                  <Link href={`/app/loans/${c.loan_id}`}>
                    <strong>{c.borrower_name}</strong> · {c.loan_number}
                  </Link>
                  <strong>{formatPaise(c.amount_paise)}</strong>
                </div>
                <div className="muted">
                  {formatDateTime(c.collected_at)} · {t(`method.${c.method}` as never)} · {c.agent_name ?? "—"} {c.status === "reversed" ? <Badge tone="danger">{t("collections.reversed_badge")}</Badge> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Pager base="/app/collections" page={page} hasNext={(data ?? []).length > PAGE_SIZE} prev={t("common.prev")} next={t("common.next")} />
    </>
  );
}

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { cleanSearch, pageOf, PAGE_SIZE } from "@/lib/dates";
import { Badge, Empty, Pager } from "@/components/ui";

export const metadata = { title: "Borrowers" };

interface Row {
  id: string;
  full_name: string;
  mobile: string;
  village: string | null;
  status: string;
}

export default async function BorrowersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const active = session?.active;
  if (!session || !active) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const q = cleanSearch(sp.q);
  const page = pageOf(sp.page);
  const from = (page - 1) * PAGE_SIZE;

  let query = supabase.from("agency_borrowers").select("id, full_name, mobile, village, status").eq("organization_id", active.organization_id);
  if (q) query = query.or(`full_name.ilike.%${q}%,mobile.ilike.%${q}%`);
  const { data, error } = await query.order("full_name", { ascending: true }).range(from, from + PAGE_SIZE);
  const rows = ((data ?? []) as Row[]).slice(0, PAGE_SIZE);
  const hasNext = (data ?? []).length > PAGE_SIZE;

  const canRegister = active.role === "admin" || undefined;
  let agentCanRegister = false;
  if (active.role === "agent") {
    const { data: s } = await supabase.from("organization_settings").select("agent_can_register_borrowers").eq("organization_id", active.organization_id).maybeSingle();
    agentCanRegister = Boolean(s?.agent_can_register_borrowers);
  }

  return (
    <>
      <div className="row between">
        <h1>{t("nav.borrowers")}</h1>
        {canRegister || agentCanRegister ? (
          <Link className="btn" href="/app/borrowers/new">
            + {t("borrowers.register")}
          </Link>
        ) : null}
      </div>
      <form className="row" method="get">
        <input name="q" defaultValue={q} placeholder={t("common.search_name_mobile")} style={{ flex: 1 }} />
        <button className="btn secondary">{t("common.search")}</button>
      </form>
      {error ? <p className="msg error">{t("err.unknown")}</p> : null}
      <div className="card" style={{ marginTop: 12 }}>
        {rows.length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {rows.map((b) => (
              <li key={b.id} className="row between">
                <Link href={`/app/borrowers/${b.id}`}>
                  <strong>{b.full_name}</strong>
                  <div className="muted">
                    {b.mobile}
                    {b.village ? ` · ${b.village}` : ""}
                  </div>
                </Link>
                {b.status !== "active" ? <Badge tone="warn">{t("common.inactive")}</Badge> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Pager base="/app/borrowers" page={page} hasNext={hasNext} prev={t("common.prev")} next={t("common.next")} params={q ? { q } : {}} />
    </>
  );
}

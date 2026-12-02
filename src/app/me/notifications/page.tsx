import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT, type Key } from "@/lib/i18n/server";
import { Empty } from "@/components/ui";
import { formatDateTime, formatPaise } from "@/lib/money";
import { markReadAction } from "@/app/actions/me";

export const metadata = { title: "Notifications" };

interface Row {
  id: string;
  event_type: string;
  params: Record<string, string | number | null> | null;
  read_at: string | null;
  created_at: string;
}

const KNOWN = ["link_requested", "payment_recorded", "payment_reversed", "loan_closed", "penalty_added", "penalty_waived", "penalty_reversed"];

export default async function NotificationsPage() {
  const session = await getSession();
  if (!session) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const { data } = await supabase.from("notifications").select("id, event_type, params, read_at, created_at").order("created_at", { ascending: false }).limit(50);
  const rows = (data ?? []) as Row[];
  const unread = rows.some((r) => !r.read_at);

  function text(r: Row): string {
    const key = `notif.${r.event_type}` as Key;
    if (!KNOWN.includes(r.event_type)) return t("notif.generic");
    const p = r.params ?? {};
    return t(key, {
      loan: String(p.loan_number ?? ""),
      amount: typeof p.amount_paise === "number" ? formatPaise(p.amount_paise) : "",
    });
  }

  return (
    <>
      <div className="row between">
        <h1>{t("me.notifications")}</h1>
        {unread ? (
          <form action={markReadAction}>
            <button className="btn secondary">{t("me.mark_read")}</button>
          </form>
        ) : null}
      </div>
      <div className="card">
        {rows.length === 0 ? (
          <Empty>{t("common.none")}</Empty>
        ) : (
          <ul className="list">
            {rows.map((r) => (
              <li key={r.id} style={{ fontWeight: r.read_at ? 400 : 700 }}>
                {text(r)}
                <div className="muted" style={{ fontWeight: 400 }}>
                  {formatDateTime(r.created_at)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

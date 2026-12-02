import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { Stat } from "@/components/ui";

export const metadata = { title: "My loans" };

export default async function MePage() {
  const session = await getSession();
  if (!session) return null;
  const { t } = await getT();

  if (!session.hasBorrowerIdentity) {
    return (
      <>
        <h1>{t("me.title")}</h1>
        <div className="card">
          <p>{t("me.verify_needed")}</p>
          <Link className="btn" href="/me/verify">
            {t("me.verify_btn")}
          </Link>
        </div>
      </>
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("borrower_dashboard");
  const d = (data ?? {}) as Record<string, number>;
  return (
    <>
      <h1>{t("me.title")}</h1>
      {error ? <p className="msg error">{t("err.unknown")}</p> : null}
      <div className="cards">
        <Stat label={t("me.linked_agencies")} value={d.linked_agencies} />
        <Stat label={t("me.pending_requests")} value={d.pending_link_requests} />
        <Stat label={t("dash.active_loans")} value={d.active_loans} />
        <Stat label={t("dash.outstanding")} value={d.outstanding_paise} money />
        <Stat label={t("me.unread")} value={d.unread_notifications} />
      </div>
      {Number(d.pending_link_requests) > 0 ? (
        <p className="msg warn">
          {t("me.requests_waiting")} <Link href="/me/agencies">{t("me.agencies")}</Link>
        </p>
      ) : null}
    </>
  );
}

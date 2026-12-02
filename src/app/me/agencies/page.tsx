import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/i18n/server";
import { ActionForm } from "@/components/ActionForm";
import { Badge, Empty } from "@/components/ui";
import { formatDateTime } from "@/lib/money";
import { respondLinkAction } from "@/app/actions/me";

export const metadata = { title: "Agencies" };

interface LinkRow {
  id: string;
  status: string;
  requested_at: string;
  organizations: { name: string } | { name: string }[] | null;
}

export default async function AgenciesPage() {
  const session = await getSession();
  if (!session) return null;
  const { t } = await getT();
  const supabase = await createClient();
  const { data } = await supabase.from("borrower_agency_links").select("id, status, requested_at, organizations(name)").order("requested_at", { ascending: false });
  const rows = (data ?? []) as LinkRow[];
  const name = (r: LinkRow) => (Array.isArray(r.organizations) ? r.organizations[0]?.name : r.organizations?.name) ?? "—";

  return (
    <>
      <h1>{t("me.agencies")}</h1>
      <p className="muted">{t("me.consent_hint")}</p>
      {rows.length === 0 ? (
        <Empty>{t("common.none")}</Empty>
      ) : (
        rows.map((r) => (
          <div key={r.id} className="card">
            <div className="row between">
              <strong>{name(r)}</strong>
              <Badge tone={r.status === "approved" ? "ok" : r.status === "requested" ? "warn" : undefined}>{t(`link.${r.status}` as never)}</Badge>
            </div>
            <div className="muted">{formatDateTime(r.requested_at)}</div>
            {r.status === "requested" ? (
              <div className="row" style={{ marginTop: 8 }}>
                <ActionForm action={respondLinkAction} submit={t("me.approve")}>
                  <input type="hidden" name="link" value={r.id} />
                  <input type="hidden" name="decision" value="approve" />
                </ActionForm>
                <ActionForm action={respondLinkAction} submit={t("me.decline")} variant="secondary">
                  <input type="hidden" name="link" value={r.id} />
                  <input type="hidden" name="decision" value="decline" />
                </ActionForm>
              </div>
            ) : null}
            {r.status === "approved" ? (
              <div style={{ marginTop: 8 }}>
                <ActionForm action={respondLinkAction} submit={t("me.revoke")} variant="danger">
                  <input type="hidden" name="link" value={r.id} />
                  <input type="hidden" name="decision" value="decline" />
                </ActionForm>
              </div>
            ) : null}
          </div>
        ))
      )}
    </>
  );
}

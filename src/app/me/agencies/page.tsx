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
  organization_id: string;
}

export default async function AgenciesPage() {
  const session = await getSession();
  if (!session) return null;
  const { t } = await getT();
  const supabase = await createClient();
  // No embedded join: links have no foreign key to organizations, so an embed fails and the page showed nothing.
  // A borrower can read an agency's name only after approving it (RLS), so pending requests use a neutral label.
  const [{ data }, { data: orgs }] = await Promise.all([
    supabase.from("borrower_agency_links").select("id, status, requested_at, organization_id").order("requested_at", { ascending: false }),
    supabase.from("organizations").select("id, name"),
  ]);
  const rows = (data ?? []) as LinkRow[];
  const names = new Map<string, string>(((orgs ?? []) as { id: string; name: string }[]).map((o) => [o.id, o.name]));
  const name = (r: LinkRow) => names.get(r.organization_id) ?? t("me.agency_hidden");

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

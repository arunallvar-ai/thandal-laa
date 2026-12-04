import { View } from "react-native";
import { useI18n, type Key } from "@/lib/i18n";
import { useData } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { formatDateTime } from "@/lib/format";
import { Badge, Card, Empty, Screen, Skeleton, T } from "@/components/ui";
import { ActionCard } from "@/components/Action";

interface Link {
  id: string;
  status: string;
  requested_at: string;
  organizations: { name: string } | { name: string }[] | null;
}

/** Consent: an agency sees the borrower's portal only after the borrower approves it here. */
export default function Agencies() {
  const { t } = useI18n();
  const { data, loading, refreshing, refresh, reload } = useData(async () => {
    const { data: rows } = await supabase.from("borrower_agency_links").select("id, status, requested_at, organizations(name)").order("requested_at", { ascending: false });
    return (rows ?? []) as Link[];
  });
  if (loading) return <Skeleton rows={3} />;
  const respond = async (id: string, approve: boolean) => (await supabase.rpc("respond_to_link", { p_link: id, p_approve: approve })).error;
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <T tone="muted">{t("me.consent_hint")}</T>
      {(data ?? []).length === 0 ? (
        <Card>
          <Empty text={t("common.none")} icon="business-outline" />
        </Card>
      ) : (
        (data ?? []).map((l) => {
          const org = Array.isArray(l.organizations) ? l.organizations[0] : l.organizations;
          return (
            <Card key={l.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <T style={{ fontWeight: "700", flex: 1 }}>{org?.name ?? "—"}</T>
                <Badge text={t(`link.${l.status}` as Key)} tone={l.status === "approved" ? "ok" : l.status === "requested" ? "warn" : undefined} />
              </View>
              <T variant="small" tone="muted">
                {formatDateTime(l.requested_at)}
              </T>
              {l.status === "requested" ? (
                <>
                  <ActionCard title={t("me.approve")} icon="checkmark-circle-outline" submit={t("me.approve")} okText={t("me.link_approved")} run={() => respond(l.id, true)} onDone={reload} />
                  <ActionCard title={t("me.decline")} icon="close-circle-outline" submit={t("me.decline")} okText={t("me.link_declined")} run={() => respond(l.id, false)} onDone={reload} />
                </>
              ) : null}
              {l.status === "approved" ? <ActionCard title={t("me.revoke")} danger submit={t("me.revoke")} run={() => respond(l.id, false)} onDone={reload} /> : null}
            </Card>
          );
        })
      )}
    </Screen>
  );
}

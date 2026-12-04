import { View } from "react-native";
import { router } from "expo-router";
import { useAgency } from "@/lib/session";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useData } from "@/lib/useData";
import { dashboard } from "@/features/collect/queries";
import { shortRupees } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { Button, Card, KV, Msg, Screen, Skeleton, Stat, T } from "@/components/ui";
import { NetBanner } from "@/features/collect/NetBanner";

/** Dashboard tab: today's progress and the agency (admin) or personal (agent) numbers. */
export default function Dashboard() {
  const { org, isAdmin } = useAgency();
  const { t } = useI18n();
  const { data, loading, refreshing, refresh } = useData(async () => {
    const [d, rules] = await Promise.all([
      dashboard(org, isAdmin),
      isAdmin ? supabase.from("organization_settings").select("financial_rules_status").eq("organization_id", org).maybeSingle() : Promise.resolve(null),
    ]);
    return { d, rulesPending: Boolean(rules && rules.data && rules.data.financial_rules_status !== "approved") };
  }, [org, isAdmin]);

  if (loading) return <Skeleton rows={4} />;
  const d = data?.d ?? {};

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <NetBanner />
      {data?.rulesPending ? <Msg text={t("dash.rules_pending")} tone="warn" /> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Stat label={t("dash.collected_today")} value={shortRupees(d.collected_today_paise)} tone="ok" />
        <Stat label={t("dash.expected_today")} value={shortRupees(d.expected_today_paise)} />
      </View>
      <Progress collected={Number(d.collected_today_paise ?? 0)} expected={Number(d.expected_today_paise ?? 0)} />
      {isAdmin ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Stat label={t("dash.overdue")} value={String(d.overdue_count ?? 0)} tone={Number(d.overdue_count) > 0 ? "danger" : undefined} />
          <Stat label={t("dash.outstanding")} value={shortRupees(d.outstanding_paise)} />
        </View>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Stat label={t("dash.pending_collections")} value={String(d.pending_collection_count ?? 0)} />
          <Stat label={t("dash.unsettled")} value={shortRupees(d.unsettled_paise)} />
        </View>
      )}

      <Card style={{ gap: 0 }}>
        <T variant="h2" style={{ marginBottom: 4 }}>
          {t("dash.more_numbers")}
        </T>
        {isAdmin ? (
          <>
            <KV first label={t("dash.borrowers")} value={String(d.borrowers ?? 0)} />
            <KV label={t("dash.active_loans")} value={String(d.active_loans ?? 0)} />
            <KV label={t("dash.disbursed")} value={shortRupees(d.principal_disbursed_paise)} />
            <KV label={t("dash.penalty_outstanding")} value={shortRupees(d.penalty_outstanding_paise)} />
            <KV label={t("dash.pending_settlements")} value={String(d.pending_settlements ?? 0)} />
            <KV label={t("dash.pending_settlement_amount")} value={shortRupees(d.pending_settlement_paise)} />
          </>
        ) : (
          <>
            <KV first label={t("dash.assigned_borrowers")} value={String(d.assigned_borrowers ?? 0)} />
            <KV label={t("dash.pending_settlement_amount")} value={shortRupees(d.pending_settlement_paise)} />
          </>
        )}
      </Card>
      {isAdmin && Number(d.pending_settlements) > 0 ? (
        <Button title={t("dash.settlement_queue")} variant="secondary" icon="wallet-outline" onPress={() => router.push("/agency/settlements")} />
      ) : null}
      {!isAdmin && Number(d.unsettled_paise) > 0 ? <Button title={t("settlements.submit_title")} variant="secondary" icon="wallet-outline" onPress={() => router.push("/agency/settlements")} /> : null}
    </Screen>
  );
}

function Progress({ collected, expected }: { collected: number; expected: number }) {
  const { c } = useTheme();
  const { t } = useI18n();
  if (expected <= 0) return null;
  const pct = Math.min(1, collected / expected);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ height: 10, borderRadius: 999, backgroundColor: c.soft, overflow: "hidden" }}>
        <View style={{ width: `${Math.round(pct * 100)}%`, height: "100%", backgroundColor: c.ok, borderRadius: 999 }} />
      </View>
      <T variant="small" tone="muted">
        {t("m.progress", { pct: Math.round(pct * 100) })}
      </T>
    </View>
  );
}

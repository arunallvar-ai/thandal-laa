import { View } from "react-native";
import { router } from "expo-router";
import { useSession } from "@/lib/session";
import { useI18n } from "@/lib/i18n";
import { useData, must } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { shortRupees } from "@/lib/format";
import { Button, Card, Msg, Screen, Skeleton, Stat, T } from "@/components/ui";

export default function BorrowerHome() {
  const { profile } = useSession();
  const { t } = useI18n();
  const { data, loading, refreshing, refresh } = useData(async () => (profile?.hasBorrowerIdentity ? (must(await supabase.rpc("borrower_dashboard")) as Record<string, number>) : null), [profile?.hasBorrowerIdentity]);

  if (!profile?.hasBorrowerIdentity) {
    return (
      <Screen>
        <Card style={{ gap: 12 }}>
          <T>{t("me.verify_needed")}</T>
          <Button title={t("me.verify_btn")} onPress={() => router.push("/verify")} />
        </Card>
      </Screen>
    );
  }
  if (loading) return <Skeleton rows={3} />;
  const d = data ?? {};
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {Number(d.pending_link_requests) > 0 ? <Msg text={t("me.requests_waiting")} tone="warn" /> : null}
      {Number(d.pending_link_requests) > 0 ? <Button title={t("me.agencies")} onPress={() => router.push("/me/agencies")} /> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Stat label={t("dash.outstanding")} value={shortRupees(d.outstanding_paise)} />
        <Stat label={t("dash.active_loans")} value={String(d.active_loans ?? 0)} />
        <Stat label={t("me.linked_agencies")} value={String(d.linked_agencies ?? 0)} />
        <Stat label={t("me.unread")} value={String(d.unread_notifications ?? 0)} />
      </View>
      <Button title={t("nav.loans")} variant="secondary" icon="document-text-outline" onPress={() => router.push("/me/loans")} />
    </Screen>
  );
}

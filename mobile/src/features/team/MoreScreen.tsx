import { router } from "expo-router";
import { useAgency, useSession } from "@/lib/session";
import { useI18n } from "@/lib/i18n";
import { usePending } from "@/features/collect/offline";
import { Badge, List, Row, Screen, T } from "@/components/ui";

export default function More() {
  const { isAdmin } = useAgency();
  const { profile } = useSession();
  const { t } = useI18n();
  const pending = usePending().length;
  return (
    <Screen>
      <List>
        {!isAdmin ? <Row first icon="document-text-outline" title={t("nav.loans")} onPress={() => router.push("/agency/loans")} /> : null}
        <Row first={isAdmin} icon="wallet-outline" title={t("nav.settlements")} onPress={() => router.push("/agency/settlements")} />
        <Row icon="receipt-outline" title={t("nav.collections")} onPress={() => router.push("/agency/collections")} />
        <Row icon="alert-circle-outline" title={t("nav.penalties")} onPress={() => router.push("/agency/penalties")} />
        <Row icon="cloud-upload-outline" title={t("m.pending_title")} right={pending ? <Badge text={String(pending)} tone="warn" /> : undefined} onPress={() => router.push("/agency/pending")} />
      </List>
      {isAdmin ? (
        <List>
          <Row first icon="person-add-outline" title={t("nav.agents")} onPress={() => router.push("/agency/agents")} />
          <Row icon="settings-outline" title={t("nav.settings")} onPress={() => router.push("/agency/settings")} />
        </List>
      ) : null}
      <List>
        <Row first icon="person-circle-outline" title={t("m.account")} subtitle={profile?.email ?? undefined} onPress={() => router.push("/agency/account")} />
      </List>
      <T variant="small" tone="muted" style={{ textAlign: "center" }}>
        {t("app.name")} · v0.1.0
      </T>
    </Screen>
  );
}

import { useState } from "react";
import { View } from "react-native";
import { useI18n } from "@/lib/i18n";
import { discardPending, flushPending, retryPending, usePending } from "@/features/collect/offline";
import { formatDateTime, formatPaise } from "@/lib/format";
import { Button, Card, Empty, Msg, Screen, T } from "@/components/ui";

/** Payments saved on the phone while offline, waiting to be sent. */
export default function Pending() {
  const items = usePending();
  const { t, tErr } = useI18n();
  const [busy, setBusy] = useState(false);
  return (
    <Screen>
      <T tone="muted">{t("m.pending_hint")}</T>
      {items.length === 0 ? (
        <Card>
          <Empty text={t("m.pending_none")} icon="cloud-done-outline" />
        </Card>
      ) : (
        <>
          <Button
            title={t("m.sync_now")}
            icon="sync"
            busy={busy}
            onPress={async () => {
              setBusy(true);
              await flushPending();
              setBusy(false);
            }}
          />
          {items.map((p) => (
            <Card key={p.key} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <T style={{ fontWeight: "700" }}>{p.borrowerName}</T>
                <T style={{ fontWeight: "700" }}>{formatPaise(p.amountPaise)}</T>
              </View>
              <T variant="small" tone="muted">
                {p.loanNumber} · {formatDateTime(p.collectedAt)}
              </T>
              {p.error ? (
                <>
                  <Msg text={tErr(p.error)} />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Button title={t("m.retry")} variant="secondary" style={{ flex: 1 }} onPress={() => retryPending(p.key)} />
                    <Button title={t("m.discard")} variant="danger" style={{ flex: 1 }} onPress={() => discardPending(p.key)} />
                  </View>
                </>
              ) : (
                <T variant="small" tone="warn">
                  {t("m.waiting")}
                </T>
              )}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}

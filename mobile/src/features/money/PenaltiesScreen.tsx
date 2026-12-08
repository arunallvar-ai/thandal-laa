import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useData, must } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { formatDate, shortRupees } from "@/lib/format";
import { Badge, Button, Card, Empty, List, Row, Screen, Skeleton, T } from "@/components/ui";

interface P {
  id: string;
  loan_id: string;
  loan_number: string;
  borrower_name: string;
  amount_paise: number;
  reason: string;
  status: string;
  effective_date: string;
}

export default function Penalties() {
  const { org } = useAgency();
  const { t } = useI18n();
  const [limit, setLimit] = useState(50);
  const { data, loading, refreshing, refresh } = useData(async () => {
    return must(
      await supabase
        .from("penalty_feed")
        .select("id, loan_id, loan_number, borrower_name, amount_paise, reason, status, effective_date")
        .eq("organization_id", org)
        .order("effective_date", { ascending: false })
        .limit(limit),
    ) as P[];
  }, [org, limit]);

  if (loading) return <Skeleton rows={6} />;
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <T tone="muted">{t("penalties.hint")}</T>
      {(data ?? []).length === 0 ? (
        <Card>
          <Empty text={t("common.none")} />
        </Card>
      ) : (
        <List>
          {(data ?? []).map((p, i) => (
            <Row
              key={p.id}
              first={i === 0}
              title={p.borrower_name}
              subtitle={`${formatDate(p.effective_date)} · ${p.loan_number} · ${p.reason}`}
              right={
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <T style={{ fontWeight: "700" }}>{shortRupees(p.amount_paise)}</T>
                  <Badge text={t(`pstatus.${p.status}` as Key)} tone={p.status === "pending" ? "warn" : undefined} />
                </View>
              }
              onPress={() => router.push({ pathname: "/agency/loan/[id]", params: { id: p.loan_id } })}
            />
          ))}
        </List>
      )}
      {(data ?? []).length >= limit ? <Button title={t("common.next")} variant="secondary" onPress={() => setLimit(limit + 50)} /> : null}
    </Screen>
  );
}

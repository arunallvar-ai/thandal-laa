import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useData, must } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { formatDateTime, shortRupees } from "@/lib/format";
import { Badge, Button, Card, Empty, List, Row, Screen, Skeleton, T } from "@/components/ui";

interface C {
  id: string;
  loan_id: string;
  loan_number: string;
  borrower_name: string;
  agent_name: string | null;
  amount_paise: number;
  method: string;
  collected_at: string;
  status: string;
}

export default function Collections() {
  const { org, isAdmin, userId } = useAgency();
  const { t } = useI18n();
  const [limit, setLimit] = useState(50);
  const { data, loading, refreshing, refresh } = useData(async () => {
    let q = supabase.from("collection_feed").select("id, loan_id, loan_number, borrower_name, agent_name, amount_paise, method, collected_at, status").eq("organization_id", org);
    if (!isAdmin) q = q.eq("recorded_by", userId);
    return must(await q.order("collected_at", { ascending: false }).limit(limit)) as C[];
  }, [org, limit]);

  if (loading) return <Skeleton rows={6} />;
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {(data ?? []).length === 0 ? (
        <Card>
          <Empty text={t("common.none")} icon="receipt-outline" />
        </Card>
      ) : (
        <List>
          {(data ?? []).map((c, i) => (
            <Row
              key={c.id}
              first={i === 0}
              title={c.borrower_name}
              subtitle={`${formatDateTime(c.collected_at)} · ${c.loan_number}${isAdmin && c.agent_name ? ` · ${c.agent_name}` : ""}`}
              right={
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <T style={{ fontWeight: "700", textDecorationLine: c.status === "reversed" ? "line-through" : "none" }}>{shortRupees(c.amount_paise)}</T>
                  {c.status === "reversed" ? <Badge text={t("collections.reversed_badge")} tone="danger" /> : <Badge text={t(`method.${c.method}` as Key)} />}
                </View>
              }
              onPress={() => router.push({ pathname: "/agency/loan/[id]", params: { id: c.loan_id } })}
            />
          ))}
        </List>
      )}
      {(data ?? []).length >= limit ? <Button title={t("common.next")} variant="secondary" onPress={() => setLimit(limit + 50)} /> : null}
    </Screen>
  );
}

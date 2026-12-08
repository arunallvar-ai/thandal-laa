import { View } from "react-native";
import { router } from "expo-router";
import { useI18n, type Key } from "@/lib/i18n";
import { useData } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { formatDate, shortRupees } from "@/lib/format";
import { Badge, Card, Empty, List, Row, Screen, Skeleton, T } from "@/components/ui";

interface L {
  id: string;
  loan_number: string;
  status: string;
  outstanding_paise: number;
  next_due_date: string | null;
  is_overdue: boolean;
  organization_id: string;
}

/** Borrowers see only loans of agencies they approved; RLS enforces this. */
export default function MyLoans() {
  const { t } = useI18n();
  const { data, loading, refreshing, refresh } = useData(async () => {
    const [{ data: loans }, { data: orgs }] = await Promise.all([
      supabase.from("loan_overview").select("id, loan_number, status, outstanding_paise, next_due_date, is_overdue, organization_id").order("disbursed_on", { ascending: false }),
      supabase.from("organizations").select("id, name"),
    ]);
    const names = new Map(((orgs ?? []) as { id: string; name: string }[]).map((o) => [o.id, o.name]));
    return ((loans ?? []) as L[]).map((l) => ({ ...l, org: names.get(l.organization_id) ?? "" }));
  });
  if (loading) return <Skeleton rows={4} />;
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {(data ?? []).length === 0 ? (
        <Card>
          <Empty text={t("me.no_loans")} />
        </Card>
      ) : (
        <List>
          {(data ?? []).map((l, i) => (
            <Row
              key={l.id}
              first={i === 0}
              title={`${l.org} · ${l.loan_number}`}
              subtitle={l.next_due_date ? `${t("loans.next_due")}: ${formatDate(l.next_due_date)}` : t(`status.${l.status}` as Key)}
              right={
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <T style={{ fontWeight: "700" }}>{shortRupees(l.outstanding_paise)}</T>
                  {l.is_overdue ? <Badge text={t("loans.overdue")} tone="danger" /> : null}
                </View>
              }
              onPress={() => router.push({ pathname: "/me/my-loan/[id]", params: { id: l.id } })}
            />
          ))}
        </List>
      )}
    </Screen>
  );
}

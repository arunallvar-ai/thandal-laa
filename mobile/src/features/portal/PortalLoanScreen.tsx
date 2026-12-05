import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useI18n, type Key } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useData } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime, formatPaise, shortRupees, todayIst } from "@/lib/format";
import { Badge, Card, Empty, List, Msg, Row, Screen, Skeleton, Stat, T } from "@/components/ui";

export default function MyLoan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const { c } = useTheme();
  const { data, loading, refreshing, refresh } = useData(async () => {
    const { data: o } = await supabase.from("loan_overview").select("*").eq("id", id).maybeSingle();
    if (!o) return null;
    const [inst, cols, pens] = await Promise.all([
      supabase.from("loan_installments").select("seq, due_date, principal_due_paise, interest_due_paise, principal_paid_paise, interest_paid_paise").eq("loan_id", id).order("seq"),
      supabase.from("collection_feed").select("id, amount_paise, method, collected_at, status").eq("loan_id", id).order("collected_at", { ascending: false }),
      supabase.from("penalty_feed").select("id, amount_paise, reason, status, effective_date").eq("loan_id", id).order("effective_date", { ascending: false }),
    ]);
    return {
      o: o as Record<string, unknown>,
      inst: (inst.data ?? []) as { seq: number; due_date: string; principal_due_paise: number; interest_due_paise: number; principal_paid_paise: number; interest_paid_paise: number }[],
      cols: (cols.data ?? []) as { id: string; amount_paise: number; method: string; collected_at: string; status: string }[],
      pens: (pens.data ?? []) as { id: string; amount_paise: number; reason: string; status: string; effective_date: string }[],
    };
  }, [id]);
  if (loading) return <Skeleton rows={5} />;
  if (!data) {
    return (
      <Screen>
        <Msg text={t("err.loan_not_found")} />
      </Screen>
    );
  }
  const { o, inst, cols, pens } = data;
  const today = todayIst();
  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <T variant="big" style={{ flex: 1 }}>
          {String(o.loan_number)}
        </T>
        <Badge text={o.is_overdue ? t("loans.overdue") : t(`status.${String(o.status)}` as Key)} tone={o.is_overdue ? "danger" : undefined} />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Stat label={t("dash.outstanding")} value={shortRupees(o.outstanding_paise as number)} />
        <Stat label={t("loans.next_due")} value={formatDate(o.next_due_date as string | null)} />
      </View>
      <T variant="h2">{t("me.payment_history")}</T>
      {cols.length === 0 ? (
        <Card>
          <Empty text={t("common.none")} />
        </Card>
      ) : (
        <List>
          {cols.map((col, i) => (
            <Row
              key={col.id}
              first={i === 0}
              title={formatPaise(col.amount_paise)}
              subtitle={`${formatDateTime(col.collected_at)} · ${t(`method.${col.method}` as Key)}`}
              right={col.status === "reversed" ? <Badge text={t("collections.reversed_badge")} tone="danger" /> : <Ionicons name="checkmark-circle" size={20} color={c.ok} />}
            />
          ))}
        </List>
      )}
      <T variant="h2">{t("loans.schedule")}</T>
      <Card style={{ paddingVertical: 4 }}>
        {inst.map((i, idx) => {
          const due = Number(i.principal_due_paise) + Number(i.interest_due_paise);
          const paid = Number(i.principal_paid_paise) + Number(i.interest_paid_paise);
          return (
            <View key={i.seq} style={{ flexDirection: "row", paddingVertical: 10, gap: 10, borderTopWidth: idx ? 0.5 : 0, borderTopColor: c.line }}>
              <T tone="muted" style={{ width: 30 }}>
                {i.seq}
              </T>
              <T style={{ flex: 1, color: paid < due && i.due_date < today ? c.danger : c.text }}>{formatDate(i.due_date)}</T>
              <T style={{ fontWeight: "600" }}>{shortRupees(due)}</T>
              {paid >= due ? <Ionicons name="checkmark-circle" size={20} color={c.ok} /> : <View style={{ width: 20 }} />}
            </View>
          );
        })}
      </Card>
      {pens.length ? <T variant="h2">{t("nav.penalties")}</T> : null}
      {pens.map((p) => (
        <Card key={p.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <T style={{ fontWeight: "700" }}>{formatPaise(p.amount_paise)}</T>
            <Badge text={t(`pstatus.${p.status}` as Key)} />
          </View>
          <T variant="small" tone="muted">
            {formatDate(p.effective_date)} · {p.reason}
          </T>
        </Card>
      ))}
    </Screen>
  );
}

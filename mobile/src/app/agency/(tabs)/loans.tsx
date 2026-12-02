import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useData, must } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { cleanSearch, formatDate, shortRupees, todayIst } from "@/lib/format";
import { Badge, Button, Card, Empty, List, Row, Screen, Segmented, Skeleton, T } from "@/components/ui";
import { SearchBox, useDebounced } from "@/components/SearchBox";

interface LoanRow {
  id: string;
  loan_number: string;
  borrower_name: string;
  borrower_mobile: string;
  status: string;
  outstanding_paise: number;
  next_due_date: string | null;
  is_overdue: boolean;
}

type Filter = "due" | "overdue" | "active" | "all";

/** Agents: their due list (default "Due"). Admins: every loan (default "Active"). */
export default function Loans() {
  const { org, isAdmin, userId, readOnly } = useAgency();
  const { t } = useI18n();
  const [filter, setFilter] = useState<Filter>(isAdmin ? "active" : "due");
  const [q, setQ] = useState("");
  const dq = useDebounced(cleanSearch(q));
  const [limit, setLimit] = useState(50);

  const { data, loading, refreshing, refresh } = useData(async () => {
    let query = supabase
      .from("loan_overview")
      .select("id, loan_number, borrower_name, borrower_mobile, status, outstanding_paise, next_due_date, is_overdue")
      .eq("organization_id", org);
    if (!isAdmin) query = query.eq("assigned_agent_id", userId);
    if (filter !== "all") query = query.eq("status", "active");
    if (filter === "due") query = query.lte("next_due_date", todayIst());
    if (filter === "overdue") query = query.eq("is_overdue", true);
    if (dq) query = query.or(`borrower_name.ilike.%${dq}%,loan_number.ilike.%${dq}%,borrower_mobile.ilike.%${dq}%`);
    return must(await query.order("next_due_date", { ascending: true, nullsFirst: false }).limit(limit)) as LoanRow[];
  }, [org, filter, dq, limit]);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <SearchBox value={q} onChange={setQ} placeholder={t("common.search_name_mobile")} />
      <Segmented
        value={filter}
        onChange={(f) => {
          setFilter(f);
          setLimit(50);
        }}
        options={[
          ["due", t("m.filter_due")],
          ["overdue", t("loans.filter_overdue")],
          ["active", t("common.active")],
          ["all", t("common.all")],
        ]}
      />
      {isAdmin && !readOnly ? <Button title={`+ ${t("loans.new")}`} onPress={() => router.push("/agency/loan/new")} /> : null}
      {loading ? (
        <Skeleton rows={5} />
      ) : (data ?? []).length === 0 ? (
        <Card>
          <Empty text={t("common.none")} />
        </Card>
      ) : (
        <List>
          {(data ?? []).map((l, i) => (
            <Row
              key={l.id}
              first={i === 0}
              title={l.borrower_name}
              subtitle={`${l.loan_number} · ${l.next_due_date ? formatDate(l.next_due_date) : t(`status.${l.status}` as Key)}`}
              right={
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <T style={{ fontWeight: "700" }}>{shortRupees(l.outstanding_paise)}</T>
                  {l.is_overdue ? <Badge text={t("loans.overdue")} tone="danger" /> : l.status !== "active" ? <Badge text={t(`status.${l.status}` as Key)} /> : null}
                </View>
              }
              onPress={() => router.push({ pathname: "/agency/loan/[id]", params: { id: l.id } })}
            />
          ))}
        </List>
      )}
      {(data ?? []).length >= limit ? <Button title={t("common.next")} variant="secondary" onPress={() => setLimit(limit + 50)} /> : null}
    </Screen>
  );
}

import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAgency } from "@/lib/session";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useData } from "@/lib/useData";
import { dashboard, dueToday, searchTargets, type CollectTarget } from "@/lib/queries";
import { formatDateTime, shortRupees } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { Button, Card, Empty, KV, List, Msg, Screen, Skeleton, Stat, T } from "@/components/ui";
import { TargetRow } from "@/components/TargetRow";
import { NetBanner } from "@/components/NetBanner";

/** Home: today's numbers, search-to-collect, and today's due list. */
export default function Home() {
  const { org, isAdmin, readOnly, userId } = useAgency();
  const { t } = useI18n();
  const { c } = useTheme();
  const agentFilter = isAdmin ? null : userId;

  const { data, loading, refreshing, refresh } = useData(async () => {
    const [d, due, rules] = await Promise.all([
      dashboard(org, isAdmin),
      dueToday(org, agentFilter),
      isAdmin ? supabase.from("organization_settings").select("financial_rules_status").eq("organization_id", org).maybeSingle() : Promise.resolve(null),
    ]);
    return { d, due, rulesPending: Boolean(rules && rules.data && rules.data.financial_rules_status !== "approved") };
  }, [org, isAdmin]);

  const [q, setQ] = useState("");
  const [results, setResults] = useState<CollectTarget[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults(null);
      return;
    }
    const mine = ++seq.current;
    const id = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await searchTargets(org, agentFilter, term);
        if (mine === seq.current) {
          setResults(r);
          setSearchErr(false);
        }
      } catch {
        if (mine === seq.current) {
          // Offline: search inside today's cached list instead.
          const local = (data?.due.items ?? []).filter((x) => `${x.borrowerName} ${x.borrowerMobile} ${x.loanNumber}`.toLowerCase().includes(term.toLowerCase()));
          setResults(local);
          setSearchErr(local.length === 0);
        }
      } finally {
        if (mine === seq.current) setSearching(false);
      }
    }, 300);
    return () => clearTimeout(id);
  }, [q, org, agentFilter, data]);

  const d = data?.d ?? {};
  const due = data?.due.items ?? [];

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <NetBanner />
      {readOnly ? <Msg text={t("platform.banner")} tone="warn" /> : null}
      {data?.rulesPending ? <Msg text={t("dash.rules_pending")} tone="warn" /> : null}

      {!readOnly ? (
        <Card style={{ gap: 12 }}>
          <T variant="h2">{t("quick.title")}</T>
          <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.soft, borderRadius: 14, paddingHorizontal: 14, gap: 10 }}>
            <Ionicons name="search" size={20} color={c.muted} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t("quick.placeholder")}
              placeholderTextColor={c.muted}
              style={{ flex: 1, minHeight: 52, fontSize: 17, color: c.text }}
              autoCorrect={false}
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
            {searching ? <ActivityIndicator color={c.brand} /> : q ? <Ionicons name="close-circle" size={20} color={c.muted} onPress={() => setQ("")} /> : null}
          </View>
          {results && results.length === 0 ? <T tone="muted">{searchErr ? t("m.offline_search") : t("quick.no_match")}</T> : null}
          {results && results.length > 0 ? (
            <List>
              {results.map((r, i) => (
                <TargetRow key={r.loanId} item={r} first={i === 0} />
              ))}
            </List>
          ) : null}
        </Card>
      ) : null}

      {loading ? (
        <Skeleton rows={3} />
      ) : (
        <>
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
          ) : null}

          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
            <T variant="h2">{t("dash.due_list")}</T>
            <T tone="muted">{due.length}</T>
          </View>
          {data?.due.cachedAt ? <T variant="small" tone="warn">{t("m.cached", { time: formatDateTime(data.due.cachedAt) })}</T> : null}
          {due.length === 0 ? (
            <Card>
              <Empty text={t("m.all_done")} icon="checkmark-done-circle-outline" />
            </Card>
          ) : (
            <List>
              {due.map((r, i) => (
                <TargetRow key={r.loanId} item={r} first={i === 0} />
              ))}
            </List>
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
                <KV label={t("dash.pending_collections")} value={String(d.pending_collection_count ?? 0)} />
                <KV label={t("dash.unsettled")} value={shortRupees(d.unsettled_paise)} />
                <KV label={t("dash.pending_settlement_amount")} value={shortRupees(d.pending_settlement_paise)} />
              </>
            )}
          </Card>
          {!isAdmin && Number(d.unsettled_paise) > 0 ? <Button title={t("settlements.submit_title")} variant="secondary" icon="wallet-outline" onPress={() => router.push("/agency/settlements")} /> : null}
        </>
      )}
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

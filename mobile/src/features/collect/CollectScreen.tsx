import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAgency } from "@/lib/session";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useData } from "@/lib/useData";
import { dashboard, dueToday, searchTargets, type CollectTarget } from "@/features/collect/queries";
import { TodayHero } from "@/components/TodayHero";
import { formatDateTime } from "@/lib/format";
import { Card, Empty, List, Msg, Screen, Skeleton, T } from "@/components/ui";
import { TargetRow } from "@/features/collect/TargetRow";
import { NetBanner } from "@/features/collect/NetBanner";

/** Collect tab: search any borrower/loan, and today's list of loans to collect. Numbers are on the Dashboard tab. */
export default function Collect() {
  const { org, isAdmin, readOnly, userId } = useAgency();
  const { t } = useI18n();
  const { c } = useTheme();
  const agentFilter = isAdmin ? null : userId;

  const { data, loading, refreshing, refresh } = useData(async () => {
    const [due, d] = await Promise.all([dueToday(org, agentFilter), dashboard(org, isAdmin).catch(() => ({}) as Record<string, number>)]);
    return { due, d };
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

  const due = data?.due.items ?? [];

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <NetBanner />
      {readOnly ? <Msg text={t("platform.banner")} tone="warn" /> : null}

      {data ? <TodayHero collected={Number(data.d.collected_today_paise ?? 0)} expected={Number(data.d.expected_today_paise ?? 0)} /> : null}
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
        <Skeleton rows={5} />
      ) : (
        <>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
            <T variant="h2">{t("m.to_collect_today")}</T>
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
        </>
      )}
    </Screen>
  );
}


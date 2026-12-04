import { useMemo, useRef, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useData } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { signedUrl } from "@/lib/upload";
import { errorCode, formatDateTime, formatPaise, paiseToInput, parseRupeesToPaise, shortRupees, uuid } from "@/lib/format";
import { Badge, Button, Card, Chips, Empty, Field, KV, Msg, Screen, Skeleton, T, tap } from "@/components/ui";
import { ActionCard } from "@/components/Action";
import { PhotoField } from "@/components/PhotoField";

interface S {
  id: string;
  agent_name: string | null;
  agent_email: string | null;
  submitted_amount_paise: number;
  expected_amount_paise: number;
  accepted_amount_paise: number | null;
  method: string;
  reference: string | null;
  remarks: string | null;
  status: string;
  submitted_at: string;
  review_reason: string | null;
  item_count: number;
}
interface U {
  id: string;
  amount_paise: number;
  loan_number: string;
  borrower_name: string;
  collected_at: string;
}

const METHODS = ["cash", "upi", "bank_transfer", "cheque", "other"] as const;
const tone = (s: string) => (s === "accepted" ? "ok" : s === "rejected" ? "danger" : s === "partially_accepted" ? "warn" : undefined);

/** Agent: hand over collected money. Admin: review hand-overs. */
export default function Settlements() {
  const { org, isAdmin, userId, readOnly } = useAgency();
  const { t, tErr } = useI18n();
  const { c } = useTheme();

  const { data, loading, refreshing, refresh, reload } = useData(async () => {
    let q = supabase
      .from("settlement_feed")
      .select("id, agent_name, agent_email, submitted_amount_paise, expected_amount_paise, accepted_amount_paise, method, reference, remarks, status, submitted_at, review_reason, item_count")
      .eq("organization_id", org);
    if (!isAdmin) q = q.eq("agent_id", userId);
    const { data: rows } = await q.order("submitted_at", { ascending: false }).limit(50);
    let unsettled: U[] = [];
    if (!isAdmin) {
      const { data: u } = await supabase
        .from("collection_feed")
        .select("id, amount_paise, loan_number, borrower_name, collected_at")
        .eq("organization_id", org)
        .eq("recorded_by", userId)
        .eq("status", "posted")
        .eq("in_settlement", false)
        .order("collected_at", { ascending: true })
        .limit(200);
      unsettled = (u ?? []) as U[];
    }
    return { rows: (rows ?? []) as S[], unsettled };
  }, [org, isAdmin]);

  // Agent hand-over form
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const sel = useMemo(() => picked ?? new Set((data?.unsettled ?? []).map((u) => u.id)), [picked, data]);
  const total = (data?.unsettled ?? []).filter((u) => sel.has(u.id)).reduce((s, u) => s + Number(u.amount_paise), 0);
  const [amount, setAmount] = useState<string | null>(null);
  const [method, setMethod] = useState<(typeof METHODS)[number]>("cash");
  const [remarks, setRemarks] = useState("");
  const [evidence, setEvidence] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const key = useRef(uuid());

  // Admin review form
  const [decision, setDecision] = useState<"accepted" | "partially_accepted" | "rejected" | "under_review">("accepted");
  const [accepted, setAccepted] = useState("");
  const [reason, setReason] = useState("");

  if (loading) return <Skeleton rows={5} />;

  async function submit() {
    setMsg(null);
    const ids = [...sel];
    if (ids.length === 0) return setMsg({ text: t("err.invalid_collections"), ok: false });
    const paise = parseRupeesToPaise(amount ?? paiseToInput(total));
    if (paise === null || paise <= 0) return setMsg({ text: t("err.invalid_amount"), ok: false });
    setBusy(true);
    const { error } = await supabase.rpc("submit_settlement", {
      p_org: org,
      p_collection_ids: ids,
      p_amount_paise: paise,
      p_method: method,
      p_idempotency_key: key.current,
      p_reference: null,
      p_remarks: remarks.trim() || null,
      p_evidence_path: evidence,
    });
    setBusy(false);
    if (error) return setMsg({ text: /fetch|network/i.test(error.message) ? t("m.no_internet") : tErr(errorCode(error)), ok: false });
    key.current = uuid();
    setPicked(null);
    setAmount(null);
    setRemarks("");
    setMsg({ text: t("settlements.submitted"), ok: true });
    reload();
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {!isAdmin && !readOnly ? (
        <Card style={{ gap: 12 }}>
          <T variant="h2">{t("settlements.submit_title")}</T>
          <T tone="muted">{t("settlements.hint")}</T>
          {(data?.unsettled ?? []).length === 0 ? (
            <Empty text={t("settlements.nothing_to_settle")} icon="wallet-outline" />
          ) : (
            <>
              {(data?.unsettled ?? []).map((u) => {
                const on = sel.has(u.id);
                return (
                  <Pressable
                    key={u.id}
                    onPress={() => {
                      tap();
                      const next = new Set(sel);
                      if (on) next.delete(u.id);
                      else next.add(u.id);
                      setPicked(next);
                      setAmount(null);
                    }}
                    style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}
                  >
                    <Ionicons name={on ? "checkbox" : "square-outline"} size={24} color={on ? c.brand : c.muted} />
                    <View style={{ flex: 1 }}>
                      <T numberOfLines={1}>{u.borrower_name}</T>
                      <T variant="small" tone="muted">
                        {formatDateTime(u.collected_at)} · {u.loan_number}
                      </T>
                    </View>
                    <T style={{ fontWeight: "700" }}>{shortRupees(u.amount_paise)}</T>
                  </Pressable>
                );
              })}
              <KV first label={t("settlements.selected_total")} value={<T variant="money">{formatPaise(total)}</T>} />
              <Field label={t("settlements.amount")} value={amount ?? paiseToInput(total)} onChangeText={setAmount} keyboardType="decimal-pad" big />
              <Chips label={t("collect.method")} value={method} onChange={setMethod} options={METHODS.map((m) => [m, t(`method.${m}` as Key)])} />
              <Field label={t("settlements.remarks")} value={remarks} onChangeText={setRemarks} maxLength={300} />
              <PhotoField label={t("settlements.evidence")} bucket="settlement-evidence" folder={`${org}/${userId}`} onPath={setEvidence} />
              {msg ? <Msg text={msg.text} tone={msg.ok ? "ok" : "danger"} /> : null}
              <Button title={t("settlements.submit")} onPress={submit} busy={busy} big icon="send" />
            </>
          )}
          {msg?.ok && (data?.unsettled ?? []).length === 0 ? <Msg text={msg.text} tone="ok" /> : null}
        </Card>
      ) : null}

      <T variant="h2">{t("settlements.history")}</T>
      {(data?.rows ?? []).length === 0 ? (
        <Card>
          <Empty text={t("common.none")} />
        </Card>
      ) : (
        (data?.rows ?? []).map((s) => {
          const open = s.status === "submitted" || s.status === "under_review";
          return (
            <Card key={s.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <T style={{ fontWeight: "700" }}>{isAdmin ? s.agent_name || s.agent_email : formatDateTime(s.submitted_at)}</T>
                <Badge text={t(`sstatus.${s.status}` as Key)} tone={tone(s.status)} />
              </View>
              {isAdmin ? (
                <T variant="small" tone="muted">
                  {formatDateTime(s.submitted_at)}
                </T>
              ) : null}
              <KV first label={t("settlements.submitted_amount")} value={formatPaise(s.submitted_amount_paise)} />
              <KV label={t("settlements.expected")} value={formatPaise(s.expected_amount_paise)} />
              {s.accepted_amount_paise != null ? <KV label={t("settlements.accepted_amount")} value={formatPaise(s.accepted_amount_paise)} /> : null}
              {s.submitted_amount_paise !== s.expected_amount_paise ? <Badge text={t("settlements.discrepancy")} tone="warn" /> : null}
              <T variant="small" tone="muted">
                {t(`method.${s.method}` as Key)} · {s.item_count} × {s.remarks ? `· ${s.remarks}` : ""}
                {s.review_reason ? ` · ${s.review_reason}` : ""}
              </T>
              {isAdmin ? (
                <Button
                  title={t("settlements.view_evidence")}
                  variant="ghost"
                  icon="document-attach-outline"
                  onPress={async () => {
                    const { data: ev } = await supabase.from("agent_settlements").select("evidence_path").eq("id", s.id).maybeSingle();
                    const url = await signedUrl("settlement-evidence", ev?.evidence_path as string | null);
                    if (url) Linking.openURL(url);
                  }}
                />
              ) : null}
              {isAdmin && !readOnly && open ? (
                <ActionCard
                  title={t("settlements.review")}
                  icon="checkmark-done-outline"
                  submit={t("common.save")}
                  run={async () => {
                    let acc: number | null = null;
                    if (decision === "partially_accepted") {
                      acc = parseRupeesToPaise(accepted);
                      if (acc === null || acc <= 0) return "invalid_accepted_amount";
                    }
                    return (await supabase.rpc("review_settlement", { p_settlement: s.id, p_decision: decision, p_accepted_amount_paise: acc, p_reason: reason.trim() || null })).error;
                  }}
                  onDone={reload}
                >
                  <Chips
                    label={t("settlements.decision")}
                    value={decision}
                    onChange={setDecision}
                    options={(["accepted", "partially_accepted", "rejected", "under_review"] as const).map((d) => [d, t(`sstatus.${d}` as Key)])}
                  />
                  {decision === "partially_accepted" ? <Field label={`${t("settlements.accepted_amount")} (₹)`} value={accepted} onChangeText={setAccepted} keyboardType="decimal-pad" /> : null}
                  <Field label={t("common.reason")} value={reason} onChangeText={setReason} maxLength={200} />
                </ActionCard>
              ) : null}
              {isAdmin && !readOnly && open ? (
                <ActionCard
                  title={t("del.settlement")}
                  icon="trash-outline"
                  danger
                  submit={t("del.settlement")}
                  okText={t("del.done")}
                  run={async () => (await supabase.rpc("delete_settlement", { p_settlement: s.id, p_reason: reason.trim() })).error}
                  onDone={reload}
                >
                  <T variant="small" tone="muted">
                    {t("del.settlement_hint")}
                  </T>
                  <Field label={t("common.reason")} value={reason} onChangeText={setReason} maxLength={200} />
                </ActionCard>
              ) : null}
            </Card>
          );
        })
      )}
    </Screen>
  );
}

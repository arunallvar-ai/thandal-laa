import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, Linking, Platform, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { targetById, type CollectTarget } from "@/features/collect/queries";
import { recordPayment } from "@/features/collect/offline";
import { supabase } from "@/lib/supabase";
import { errorCode, formatDate, formatPaise, paiseToInput, parseRupeesToPaise, shortRupees, todayIst, uuid } from "@/lib/format";
import { Badge, Button, Card, Chips, Field, KV, Msg, Screen, Segmented, T } from "@/components/ui";

const METHODS = ["cash", "upi", "bank_transfer", "cheque", "other"] as const;
const OUTCOMES = ["not_home", "promised", "no_cash", "refused", "other"] as const;

function addDays(n: number): string {
  const [y, m, d] = todayIst().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

const nowText = () =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date());

export default function Collect() {
  const params = useLocalSearchParams<{ id: string; data?: string }>();
  const { org, isAdmin, userId, readOnly } = useAgency();
  const { t, tErr } = useI18n();
  const { c } = useTheme();

  const initial = useMemo<CollectTarget | null>(() => {
    try {
      return params.data ? (JSON.parse(params.data) as CollectTarget) : null;
    } catch {
      return null;
    }
  }, [params.data]);
  const [target, setTarget] = useState<CollectTarget | null>(initial);
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [loadErr, setLoadErr] = useState(false);

  useEffect(() => {
    let alive = true;
    targetById(org, isAdmin ? null : userId, params.id)
      .then((x) => {
        if (alive && x) setTarget(x);
        if (alive && !x && !initial) setLoadErr(true);
      })
      .catch(() => {
        if (alive && !initial) setLoadErr(true);
      });
    return () => {
      alive = false;
    };
  }, [org, isAdmin, userId, params.id, initial]);

  useEffect(() => {
    if (!target?.borrowerId) return;
    supabase
      .from("agency_borrowers")
      .select("latitude, longitude")
      .eq("id", target.borrowerId)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.latitude != null && data?.longitude != null) setGps({ lat: Number(data.latitude), lng: Number(data.longitude) });
      });
  }, [target?.borrowerId]);

  const [mode, setMode] = useState<"paid" | "not_paid">("paid");
  const [amount, setAmount] = useState(initial ? paiseToInput(initial.duePaise) : "");
  const touched = useRef(false);
  useEffect(() => {
    if (target && !touched.current) setAmount(paiseToInput(target.duePaise));
  }, [target]);
  const [method, setMethod] = useState<(typeof METHODS)[number]>("cash");
  const [extra, setExtra] = useState(false);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number]>("not_home");
  const [promise, setPromise] = useState(addDays(1));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);
  const [clock, setClock] = useState(nowText());
  // One key per entry, kept across retries: a double tap or a retry can never post twice.
  const key = useRef(uuid());
  const collectedAt = useRef<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setClock(nowText()), 15000);
    return () => clearInterval(id);
  }, []);

  if (loadErr && !target) {
    return (
      <Screen>
        <Msg text={t("err.loan_not_found")} />
      </Screen>
    );
  }
  if (!target) return <Screen>{null}</Screen>;

  async function pay() {
    if (!target) return;
    setErr(null);
    const paise = parseRupeesToPaise(amount);
    if (paise === null || paise <= 0) return setErr(t("err.invalid_amount"));
    setBusy(true);
    collectedAt.current ??= new Date().toISOString();
    const res = await recordPayment({
      key: key.current,
      org,
      loanId: target.loanId,
      amountPaise: paise,
      method,
      reference: reference.trim() || null,
      notes: notes.trim() || null,
      collectedAt: collectedAt.current,
      borrowerName: target.borrowerName,
      loanNumber: target.loanNumber,
    });
    setBusy(false);
    if (res.status === "error") return setErr(tErr(res.code));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    if (res.status === "queued") {
      setDone({ text: t("m.saved_offline", { amount: formatPaise(paise) }), tone: "warn" });
    } else {
      let text = t("collect.ok", { outstanding: formatPaise(res.outstandingPaise) });
      if (res.replayed) text = `${t("collect.replayed")} ${text}`;
      if (res.loanClosed) text = `${text} ${t("collect.loan_closed")}`;
      setDone({ text, tone: "ok" });
    }
  }

  async function notPaid() {
    if (!target) return;
    setErr(null);
    setBusy(true);
    const { error } = await supabase.rpc("record_attempt", {
      p_org: org,
      p_borrower: target.borrowerId,
      p_outcome: outcome,
      p_loan: target.loanId,
      p_promised_date: outcome === "promised" ? promise : null,
      p_note: notes.trim() || null,
    });
    setBusy(false);
    if (error) return setErr(/fetch|network/i.test(error.message) ? t("m.no_internet") : tErr(errorCode(error)));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    setDone({ text: t("m.visit_saved"), tone: "ok" });
  }

  const phone = target.borrowerMobile;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <Screen keyboard>
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T variant="big" numberOfLines={1}>
                {target.borrowerName}
              </T>
              <T tone="muted">
                {target.loanNumber} · {phone.replace(/^\+91/, "")}
              </T>
            </View>
            {target.isOverdue ? <Badge text={t("loans.overdue")} tone="danger" /> : null}
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button title={t("m.call")} icon="call" variant="secondary" style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${phone}`)} />
            <Button
              title={t("m.directions")}
              icon="navigate"
              variant="secondary"
              style={{ flex: 1 }}
              disabled={!gps}
              onPress={() => gps && Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${gps.lat},${gps.lng}`)}
            />
          </View>
          <View>
            <KV first label={t("quick.due")} value={<T variant="money">{shortRupees(target.duePaise)}</T>} />
            <KV label={t("dash.outstanding")} value={shortRupees(target.outstandingPaise)} />
            {target.nextDueDate ? <KV label={t("loans.next_due")} value={formatDate(target.nextDueDate)} /> : null}
          </View>
          <Button title={t("m.loan_details")} variant="ghost" onPress={() => router.push({ pathname: "/agency/loan/[id]", params: { id: target.loanId } })} />
        </Card>

        {readOnly ? <Msg text={t("platform.banner")} tone="warn" /> : done ? (
          <Done text={done.text} tone={done.tone} onNext={() => router.back()} />
        ) : (
          <Card style={{ gap: 16 }}>
            <Segmented
              value={mode}
              options={[
                ["paid", t("m.paid")],
                ["not_paid", t("m.not_paid")],
              ]}
              onChange={(v) => {
                setMode(v);
                setErr(null);
              }}
            />
            {mode === "paid" ? (
              <>
                <Field
                  label={t("collect.amount")}
                  value={amount}
                  onChangeText={(v) => {
                    touched.current = true;
                    setAmount(v);
                  }}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  big
                />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Ionicons name="time-outline" size={18} color={c.muted} />
                  <T tone="muted">{t("quick.when")}</T>
                  <T style={{ fontWeight: "700" }}>{clock}</T>
                  <Badge text={t("quick.auto")} tone="ok" />
                </View>
                <Chips label={t("collect.method")} value={method} onChange={setMethod} options={METHODS.map((m) => [m, t(`method.${m}` as Key)])} />
                {extra ? (
                  <>
                    <Field label={t("collect.reference")} value={reference} onChangeText={setReference} maxLength={100} />
                    <Field label={t("collect.notes")} value={notes} onChangeText={setNotes} maxLength={300} />
                  </>
                ) : (
                  <Button title={t("collect.extra")} variant="ghost" icon="add" onPress={() => setExtra(true)} />
                )}
                {err ? <Msg text={err} /> : null}
                <Button title={t("collect.submit")} onPress={pay} busy={busy} big icon="checkmark-circle" />
              </>
            ) : (
              <>
                <Chips label={t("attempts.outcome")} value={outcome} onChange={setOutcome} options={OUTCOMES.map((o) => [o, t(`attempts.${o}` as Key)])} />
                {outcome === "promised" ? (
                  <Chips
                    label={t("attempts.promised_date")}
                    value={promise}
                    onChange={setPromise}
                    options={[
                      [addDays(1), t("m.tomorrow")],
                      [addDays(2), t("m.in_days", { n: 2 })],
                      [addDays(7), t("m.in_days", { n: 7 })],
                    ]}
                  />
                ) : null}
                <Field label={t("attempts.note")} value={notes} onChangeText={setNotes} maxLength={300} />
                {err ? <Msg text={err} /> : null}
                <Button title={t("attempts.record")} onPress={notPaid} busy={busy} big variant="secondary" icon="walk" />
              </>
            )}
          </Card>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Done({ text, tone, onNext }: { text: string; tone: "ok" | "warn"; onNext: () => void }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const scale = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 5 }).start();
  }, [scale]);
  const fg = tone === "ok" ? c.ok : c.warn;
  const bg = tone === "ok" ? c.okBg : c.warnBg;
  return (
    <Card style={{ alignItems: "center", gap: 12, paddingVertical: 24 }}>
      <Animated.View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: bg, alignItems: "center", justifyContent: "center", transform: [{ scale }] }}>
        <Ionicons name={tone === "ok" ? "checkmark" : "cloud-upload-outline"} size={40} color={fg} />
      </Animated.View>
      <T style={{ color: fg, textAlign: "center", fontWeight: "600" }}>{text}</T>
      <Button title={t("quick.next")} onPress={onNext} big style={{ alignSelf: "stretch" }} />
    </Card>
  );
}

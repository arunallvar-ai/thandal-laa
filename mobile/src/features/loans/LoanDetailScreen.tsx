import { useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useData, must } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { targetById, targetParams } from "@/features/collect/queries";
import { errorCode, formatDate, formatDateTime, formatPaise, parseRupeesToPaise, shortRupees, todayIst } from "@/lib/format";
import { Badge, Button, Card, Chips, Empty, Field, Msg, Screen, Skeleton, Stat, T, tap } from "@/components/ui";
import { ActionCard, Toggle } from "@/components/Action";

interface Inst {
  seq: number;
  due_date: string;
  principal_due_paise: number;
  interest_due_paise: number;
  principal_paid_paise: number;
  interest_paid_paise: number;
}
interface Col {
  id: string;
  amount_paise: number;
  method: string;
  collected_at: string;
  status: string;
  agent_name: string | null;
  reference: string | null;
  in_settlement: boolean;
}
interface Pen {
  id: string;
  amount_paise: number;
  paid_paise: number;
  waived_paise: number;
  reason: string;
  status: string;
  effective_date: string;
}

const STATUSES = ["active", "closed", "cancelled", "written_off"] as const;

export default function LoanDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { org, isAdmin, userId, readOnly } = useAgency();
  const { t, tErr } = useI18n();
  const { c } = useTheme();
  const [showAll, setShowAll] = useState(false);
  const [schedOpen, setSchedOpen] = useState(false);

  const { data, loading, refreshing, refresh, reload } = useData(async () => {
    const o = must(await supabase.from("loan_overview").select("*").eq("id", id).eq("organization_id", org).maybeSingle()) as Record<string, unknown> | null;
    if (!o) return null;
    const [loan, inst, cols, pens, settings, allocs] = await Promise.all([
      supabase.from("loans").select("*").eq("id", id).maybeSingle(),
      supabase.from("loan_installments").select("seq, due_date, principal_due_paise, interest_due_paise, principal_paid_paise, interest_paid_paise").eq("loan_id", id).order("seq"),
      supabase.from("collection_feed").select("id, amount_paise, method, collected_at, status, agent_name, reference, in_settlement").eq("loan_id", id).order("collected_at", { ascending: false }).limit(50),
      supabase.from("penalty_feed").select("id, amount_paise, paid_paise, waived_paise, reason, status, effective_date").eq("loan_id", id).order("effective_date", { ascending: false }),
      supabase.from("organization_settings").select("agent_can_add_penalties, financial_rules_status").eq("organization_id", org).maybeSingle(),
      supabase.from("collection_allocations").select("collection_id, target_type, amount_paise").eq("loan_id", id),
    ]);
    return {
      o,
      loan: loan.data as Record<string, unknown> | null,
      inst: (inst.data ?? []) as Inst[],
      cols: (cols.data ?? []) as Col[],
      pens: (pens.data ?? []) as Pen[],
      settings: settings.data as { agent_can_add_penalties: boolean; financial_rules_status: string } | null,
      allocs: (allocs.data ?? []) as { collection_id: string; target_type: string; amount_paise: number }[],
    };
  }, [id, org]);

  // Form state for the folded actions.
  const [reason, setReason] = useState("");
  const [penAmount, setPenAmount] = useState("");
  const [toStatus, setToStatus] = useState<(typeof STATUSES)[number]>("closed");
  const [authorize, setAuthorize] = useState(false);
  const [delId, setDelId] = useState<string | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [delMsg, setDelMsg] = useState<string | null>(null);

  if (loading) return <Skeleton rows={6} />;
  if (!data) {
    return (
      <Screen>
        <Msg text={t("err.loan_not_found")} />
      </Screen>
    );
  }
  const { o, loan, inst, cols, pens, settings } = data;
  const isActive = o.status === "active";
  const canCollect = !readOnly && isActive && (isAdmin || o.assigned_agent_id === userId);
  const canPenalty = !readOnly && isActive && (isAdmin || Boolean(settings?.agent_can_add_penalties));
  const today = todayIst();
  const dueOf = (i: Inst) => Number(i.principal_due_paise) + Number(i.interest_due_paise);
  const paidOf = (i: Inst) => Number(i.principal_paid_paise) + Number(i.interest_paid_paise);
  const paidCount = inst.filter((i) => paidOf(i) >= dueOf(i)).length;
  const next = inst.find((i) => paidOf(i) < dueOf(i));
  const schedPct = inst.length ? paidCount / inst.length : 0;
  const visible = showAll ? inst : inst.filter((i, idx) => i.due_date >= today || idx >= inst.length - 3 || i.principal_paid_paise + i.interest_paid_paise < i.principal_due_paise + i.interest_due_paise).slice(0, 8);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <T variant="big" style={{ flex: 1 }}>
            {String(o.loan_number)}
          </T>
          <Badge text={o.is_overdue ? t("loans.overdue") : t(`status.${String(o.status)}` as Key)} tone={o.is_overdue ? "danger" : isActive ? "ok" : undefined} />
        </View>
        <Pressable
          onPress={() => {
            tap();
            router.push({ pathname: "/agency/borrower/[id]", params: { id: String(o.agency_borrower_id) } });
          }}
          style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          <Ionicons name="person-outline" size={18} color={c.link} />
          <T tone="link" style={{ fontWeight: "600" }}>
            {String(o.borrower_name)}
          </T>
          <T tone="muted">· {String(o.borrower_mobile).replace(/^\+91/, "")}</T>
        </Pressable>
        {loan && loan.loan_type && loan.loan_type !== "standard" ? (
          <View style={{ gap: 4 }}>
            <Badge text={t(`ltype.${String(loan.loan_type)}` as Key)} />
            {loan.loan_type === "upfront_interest" ? (
              <T variant="small">
                {t("loans.upfront_taken")}: {formatPaise(Number(loan.upfront_interest_paise))} · {t("loans.cash_given")}: {formatPaise(Number(loan.net_disbursed_paise))}
              </T>
            ) : null}
          </View>
        ) : null}
        {loan ? (
          <T variant="small" tone="muted">
            {t(`freq.${String(loan.frequency)}` as Key)} · {String(loan.installment_count)} × · {t("loans.rate")}: {String(loan.interest_rate_percent ?? "—")}% · {t("loans.disbursed_on")}: {formatDate(String(loan.disbursed_on))}
          </T>
        ) : null}
      </Card>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Stat label={t("dash.outstanding")} value={shortRupees(o.outstanding_paise as number)} tone="gold" />
        <Stat label={t("loans.total_repayable")} value={shortRupees(o.total_repayable_paise as number)} />
        <Stat label={t("loans.principal")} value={shortRupees(o.principal_paise as number)} />
        <Stat label={t("loans.penalty_due")} value={shortRupees(o.penalty_outstanding_paise as number)} tone={Number(o.penalty_outstanding_paise) > 0 ? "danger" : undefined} />
      </View>

      {canCollect ? (
        <>
          {settings?.financial_rules_status !== "approved" ? <Msg text={t("err.financial_rules_pending")} tone="warn" /> : null}
          <Button
            title={t("quick.title")}
            icon="cash-outline"
            big
            onPress={async () => {
              const tg = await targetById(org, isAdmin ? null : userId, id).catch(() => null);
              if (tg) router.push({ pathname: "/agency/collect/[id]", params: targetParams(tg) });
            }}
          />
        </>
      ) : null}

      <Card style={{ gap: 12 }}>
        <Pressable
          onPress={() => {
            tap();
            setSchedOpen((v) => !v);
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: schedOpen }}
          style={{ gap: 10 }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.goldSoft, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="calendar-outline" size={20} color={c.gold} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="h2">{t("loans.schedule")}</T>
              <T variant="small" tone="muted">
                {t("loans.schedule_summary", { paid: paidCount, total: inst.length })}
                {next ? ` · ${t("loans.schedule_next", { amount: shortRupees(dueOf(next) - paidOf(next)), date: formatDate(next.due_date) })}` : ""}
              </T>
            </View>
            <Ionicons name={schedOpen ? "chevron-up" : "chevron-down"} size={22} color={c.muted} />
          </View>
          <View style={{ height: 6, borderRadius: 999, backgroundColor: c.soft, overflow: "hidden" }}>
            <View style={{ width: `${Math.round(schedPct * 100)}%`, height: "100%", backgroundColor: c.gold, borderRadius: 999 }} />
          </View>
        </Pressable>
        {schedOpen ? (
          <View>
            {visible.map((i) => {
              const due = dueOf(i);
              const paid = paidOf(i);
              const late = paid < due && i.due_date < today;
              return (
                <View key={i.seq} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, gap: 10, borderTopWidth: 0.5, borderTopColor: c.line }}>
                  <T tone="muted" style={{ width: 30 }}>
                    {i.seq}
                  </T>
                  <T style={{ flex: 1, color: late ? c.danger : c.text }}>{formatDate(i.due_date)}</T>
                  <T style={{ fontWeight: "600" }}>{shortRupees(due)}</T>
                  {paid >= due ? <Ionicons name="checkmark-circle" size={20} color={c.ok} /> : paid > 0 ? <Ionicons name="ellipse-outline" size={20} color={c.warn} /> : <View style={{ width: 20 }} />}
                </View>
              );
            })}
            {inst.length > visible.length || showAll ? <Button title={showAll ? t("m.show_less") : t("m.show_all", { n: inst.length })} variant="ghost" onPress={() => setShowAll(!showAll)} /> : null}
          </View>
        ) : null}
      </Card>

      <T variant="h2">{t("nav.collections")}</T>
      {cols.length === 0 ? (
        <Card>
          <Empty text={t("common.none")} />
        </Card>
      ) : (
        (() => {
          // Balance left after each posted payment: start from today's outstanding (same figure as the
          // Outstanding tile) and add back what each later payment paid off, newest first.
          const paidBy = new Map<string, number>();
          for (const a of data.allocs) if (a.target_type !== "advance_credit") paidBy.set(a.collection_id, (paidBy.get(a.collection_id) ?? 0) + Number(a.amount_paise));
          let running = Number(o.outstanding_paise ?? 0);
          const balance = new Map<string, number>();
          for (const col of cols) {
            if (col.status !== "posted") continue;
            balance.set(col.id, running);
            running += paidBy.get(col.id) ?? 0;
          }
          return cols.map((col) => {
            const canDelete = isAdmin && !readOnly && col.status === "posted";
            const open = delId === col.id;
            return (
              <Card key={col.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <T style={{ flex: 1, fontWeight: "700", textDecorationLine: col.status === "reversed" ? "line-through" : "none" }}>{formatPaise(col.amount_paise)}</T>
                  {col.status === "reversed" ? <Badge text={t("collections.reversed_badge")} tone="danger" /> : <Badge text={t(`method.${col.method}` as Key)} />}
                  {canDelete ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("del.payment")}
                      hitSlop={8}
                      onPress={() => {
                        tap();
                        setDelId(open ? null : col.id);
                        setDelMsg(null);
                        setReason("");
                      }}
                      style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: open ? c.danger : c.dangerBg }}
                    >
                      <Ionicons name={open ? "close" : "trash-outline"} size={17} color={open ? "#fff" : c.danger} />
                    </Pressable>
                  ) : null}
                </View>
                <T variant="small" tone="muted">
                  {formatDateTime(col.collected_at)} · {col.agent_name ?? "—"}
                  {col.reference ? ` · ${col.reference}` : ""}
                </T>
                {balance.has(col.id) ? (
                  <T variant="small" style={{ fontWeight: "700", color: c.heading }}>
                    {t("collections.balance_after", { amount: formatPaise(balance.get(col.id) ?? 0) })}
                  </T>
                ) : null}
                {open ? (
                  <View style={{ gap: 10, marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.line }}>
                    <T variant="small" tone="muted">
                      {t("del.payment_hint")}
                    </T>
                    {col.in_settlement ? <Msg text={t("err.collection_in_settlement")} tone="warn" /> : null}
                    <Field label={t("common.reason")} value={reason} onChangeText={setReason} maxLength={200} />
                    {delMsg ? <Msg text={delMsg} tone="danger" /> : null}
                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <Button title={t("common.close")} variant="secondary" style={{ flex: 1 }} onPress={() => setDelId(null)} />
                      <Button
                        title={t("del.payment")}
                        variant="danger"
                        icon="trash-outline"
                        busy={delBusy}
                        style={{ flex: 1 }}
                        onPress={async () => {
                          setDelBusy(true);
                          setDelMsg(null);
                          const { error } = await supabase.rpc("reverse_collection", { p_collection: col.id, p_reason: reason.trim() });
                          setDelBusy(false);
                          if (error) return setDelMsg(/fetch|network/i.test(error.message) ? t("m.no_internet") : tErr(errorCode(error)));
                          setDelId(null);
                          reload();
                        }}
                      />
                    </View>
                  </View>
                ) : null}
              </Card>
            );
          });
        })()
      )}

      <T variant="h2">{t("nav.penalties")}</T>
      {pens.map((p) => (
        <Card key={p.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <T style={{ fontWeight: "700" }}>{formatPaise(p.amount_paise)}</T>
            <Badge text={t(`pstatus.${p.status}` as Key)} tone={p.status === "pending" ? "warn" : undefined} />
          </View>
          <T variant="small" tone="muted">
            {formatDate(p.effective_date)} · {p.reason}
          </T>
          {isAdmin && !readOnly && (p.status === "pending" || p.status === "partially_paid") ? (
            <>
              <ActionCard title={t("penalties.waive")} submit={t("penalties.waive")} run={async () => (await supabase.rpc("adjust_penalty", { p_penalty: p.id, p_action: "waive", p_reason: reason.trim() })).error} onDone={reload}>
                <Field label={t("common.reason")} value={reason} onChangeText={setReason} maxLength={200} />
              </ActionCard>
              <ActionCard title={t("penalties.reverse")} submit={t("penalties.reverse")} danger run={async () => (await supabase.rpc("adjust_penalty", { p_penalty: p.id, p_action: "reverse", p_reason: reason.trim() })).error} onDone={reload}>
                <Field label={t("common.reason")} value={reason} onChangeText={setReason} maxLength={200} />
              </ActionCard>
            </>
          ) : null}
        </Card>
      ))}
      {pens.length === 0 ? (
        <Card>
          <Empty text={t("common.none")} />
        </Card>
      ) : null}
      {canPenalty ? (
        <ActionCard
          title={t("penalties.add")}
          icon="add-circle-outline"
          submit={t("penalties.add")}
          okText={t("penalties.added")}
          run={async () => {
            const amt = parseRupeesToPaise(penAmount);
            if (amt === null || amt <= 0) return "invalid_amount";
            return (await supabase.rpc("add_penalty", { p_org: org, p_loan: id, p_amount_paise: amt, p_reason: reason.trim(), p_effective_date: null })).error;
          }}
          onDone={() => {
            setPenAmount("");
            reload();
          }}
        >
          <T variant="small" tone="muted">
            {t("penalties.hint")}
          </T>
          <Field label={t("collect.amount")} value={penAmount} onChangeText={setPenAmount} keyboardType="number-pad" />
          <Field label={t("common.reason")} value={reason} onChangeText={setReason} maxLength={200} />
        </ActionCard>
      ) : null}

      {isAdmin && !readOnly ? (
        <ActionCard
          title={t("loans.change_status")}
          icon="swap-horizontal"
          submit={t("common.save")}
          run={async () => (await supabase.rpc("set_loan_status", { p_loan: id, p_to: toStatus, p_reason: reason.trim(), p_authorize_balance: authorize })).error}
          onDone={reload}
        >
          <Chips value={toStatus} onChange={setToStatus} options={STATUSES.filter((s) => s !== o.status).map((s) => [s, t(`status.${s}` as Key)])} />
          <Field label={t("common.reason")} value={reason} onChangeText={setReason} maxLength={200} />
          <Toggle label={t("loans.authorize_balance")} value={authorize} onChange={setAuthorize} />
        </ActionCard>
      ) : null}
      {isAdmin && !readOnly ? (
        <ActionCard
          title={t("del.loan")}
          icon="trash-outline"
          danger
          submit={t("del.loan")}
          okText={t("del.done")}
          run={async () => (await supabase.rpc("delete_loan", { p_loan: id, p_reason: reason.trim() })).error}
          onDone={() => router.back()}
        >
          <T variant="small" tone="muted">
            {t("del.loan_hint")}
          </T>
          <Field label={t("common.reason")} value={reason} onChangeText={setReason} maxLength={200} />
        </ActionCard>
      ) : null}
    </Screen>
  );
}

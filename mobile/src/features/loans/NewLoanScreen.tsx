import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useData } from "@/lib/useData";
import { cleanSearch, errorCode, formatDate, formatPaise, parseRupeesToPaise, todayIst } from "@/lib/format";
import { Button, Card, Chips, Field, KV, List, Msg, Row, Screen, T } from "@/components/ui";
import { SearchBox, useDebounced } from "@/components/SearchBox";
import { AgentPicker } from "@/features/team/AgentPicker";
import { addPeriods, previewLoan, type LoanType } from "@shared/loanPreview";

type Freq = "daily" | "weekly" | "monthly";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const METHODS = ["flat", "monthly_flat", "reducing_balance", "fixed_total"];
const BASES = ["per_term", "per_month", "per_year"];
// Common payment orders (first applied → last).
const ORDERS = ["penalty,interest,principal", "interest,principal,penalty", "interest,penalty,principal", "principal,interest,penalty"];
/** Rate bases each interest method accepts (same checks as the database). */
const basesFor = (m: string) => (m === "monthly_flat" ? ["per_month"] : m === "reducing_balance" ? ["per_month", "per_year"] : m === "fixed_total" ? [] : BASES);

const plus = (date: string, f: Freq) => addPeriods(date, f, 1);

export default function NewLoan() {
  const params = useLocalSearchParams<{ borrower?: string }>();
  const { org } = useAgency();
  const { t, tErr } = useI18n();
  const { c } = useTheme();

  const { data: settings } = useData(async () => {
    const { data } = await supabase.from("organization_settings").select("financial_rules_status, interest_method, rate_basis, allocation_order").eq("organization_id", org).maybeSingle();
    return data as { financial_rules_status: string; interest_method: string | null; rate_basis: string | null; allocation_order: string[] | null } | null;
  }, [org]);

  const [borrower, setBorrower] = useState<{ id: string; full_name: string; mobile: string } | null>(null);
  const [q, setQ] = useState("");
  const dq = useDebounced(cleanSearch(q));
  const [matches, setMatches] = useState<{ id: string; full_name: string; mobile: string }[]>([]);
  useEffect(() => {
    if (params.borrower) {
      supabase
        .from("agency_borrowers")
        .select("id, full_name, mobile")
        .eq("id", params.borrower)
        .maybeSingle()
        .then(({ data }) => data && setBorrower(data as typeof borrower));
    }
  }, [params.borrower]);
  useEffect(() => {
    if (borrower || dq.length < 2) return setMatches([]);
    supabase
      .from("agency_borrowers")
      .select("id, full_name, mobile")
      .eq("organization_id", org)
      .eq("status", "active")
      .or(`full_name.ilike.%${dq}%,mobile.ilike.%${dq}%`)
      .order("full_name")
      .limit(10)
      .then(({ data }) => setMatches((data ?? []) as typeof matches));
  }, [dq, org, borrower]);


  const today = todayIst();
  const [loanType, setLoanType] = useState<LoanType>("upfront_interest");
  const [loanNumber, setLoanNumber] = useState("");
  const [principal, setPrincipal] = useState("");
  const [freq, setFreq] = useState<Freq>("daily");
  const [count, setCount] = useState("");
  const [disbursed, setDisbursed] = useState(today);
  const [first, setFirst] = useState(plus(today, "daily"));
  const [firstTouched, setFirstTouched] = useState(false);
  const [rate, setRate] = useState("");
  const [fixed, setFixed] = useState("");
  const [agent, setAgent] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Monthly-interest loans are always repaid monthly.
  const effFreq: Freq = loanType === "interest_only" ? "monthly" : freq;
  useEffect(() => {
    if (!firstTouched && DATE_RE.test(disbursed)) setFirst(plus(disbursed, effFreq));
  }, [effFreq, disbursed, firstTouched]);

  // Per-loan rules: start from the agency's financial rules, Admin may change them for this loan only.
  const [rulesOpen, setRulesOpen] = useState(false);
  const [pickMethod, setPickMethod] = useState<string | null>(null);
  const [pickBasis, setPickBasis] = useState<string | null>(null);
  const [pickOrder, setPickOrder] = useState<string | null>(null);
  const method = pickMethod ?? settings?.interest_method ?? "flat";
  const okBases = basesFor(method);
  const wantBasis = pickBasis ?? settings?.rate_basis ?? "per_term";
  const basis = okBases.length === 0 || okBases.includes(wantBasis) ? wantBasis : okBases[0];
  const order = pickOrder ?? (settings?.allocation_order ?? ["penalty", "interest", "principal"]).join(",");
  const orderLabel = (o: string) => o.split(",").map((x) => t(`alloc.${x}` as Key)).join(" → ");
  const approved = settings?.financial_rules_status === "approved";
  const isFixed = loanType === "standard" && method === "fixed_total";
  const pp = parseRupeesToPaise(principal);
  const fp = parseRupeesToPaise(fixed);
  const n = Number(count);
  const rateNum = rate.trim() === "" ? null : Number(rate);
  const preview = previewLoan({
    type: loanType,
    principalPaise: pp ?? 0,
    ratePercent: rateNum,
    count: n,
    frequency: effFreq,
    firstDue: first,
    method,
    basis,
    fixedTotalPaise: fp,
  });

  async function create() {
    setErr(null);
    if (!borrower) return setErr(t("err.borrower_not_found"));
    if (pp === null || pp <= 0) return setErr(t("err.invalid_amount"));
    if (!Number.isInteger(n) || n < 1 || n > 1000) return setErr(t("err.invalid_installments"));
    if (!DATE_RE.test(disbursed) || !DATE_RE.test(first)) return setErr(t("err.invalid_value"));
    if (!isFixed && (rateNum === null || !Number.isFinite(rateNum) || rateNum < 0 || rateNum > 1000)) return setErr(t("err.invalid_rate"));
    if (loanType === "upfront_interest" && rateNum !== null && rateNum >= 100) return setErr(t("err.invalid_rate"));
    if (isFixed && (fp === null || fp <= 0)) return setErr(t("err.invalid_amount"));
    setBusy(true);
    const { data, error } = await supabase.rpc("create_loan", {
      p_org: org,
      p_borrower: borrower.id,
      p_loan_number: loanNumber.trim() || null,
      p_principal_paise: pp,
      p_frequency: effFreq,
      p_installment_count: n,
      p_disbursed_on: disbursed,
      p_first_due_date: first,
      p_interest_rate_percent: isFixed ? null : rateNum,
      p_fixed_total_paise: isFixed ? fp : null,
      p_assigned_agent_id: agent || null,
      p_loan_type: loanType,
      p_interest_method: loanType === "standard" ? method : null,
      p_rate_basis: loanType === "standard" && okBases.length ? basis : null,
      p_allocation_order: loanType === "interest_only" ? null : order.split(","),
    });
    setBusy(false);
    if (error) return setErr(/fetch|network/i.test(error.message) ? t("m.no_internet") : tErr(errorCode(error)));
    router.replace({ pathname: "/agency/loan/[id]", params: { id: String(data) } });
  }

  const rateLabel = loanType === "upfront_interest" ? t("ltype.rate_upfront") : loanType === "interest_only" ? t("ltype.rate_monthly") : t("loans.rate");

  return (
    <Screen keyboard>
      {settings && !approved ? <Msg text={t("dash.rules_pending")} tone="warn" /> : null}

      <Card style={{ gap: 12 }}>
        <T variant="label">{t("loans.borrower")}</T>
        {borrower ? (
          <List>
            <Row first title={borrower.full_name} subtitle={borrower.mobile.replace(/^\+91/, "")} right={<Button title={t("common.change")} variant="ghost" onPress={() => setBorrower(null)} />} />
          </List>
        ) : (
          <>
            <SearchBox value={q} onChange={setQ} placeholder={t("common.search_name_mobile")} />
            {matches.length ? (
              <List>
                {matches.map((m, i) => (
                  <Row key={m.id} first={i === 0} title={m.full_name} subtitle={m.mobile.replace(/^\+91/, "")} onPress={() => setBorrower(m)} />
                ))}
              </List>
            ) : null}
          </>
        )}
      </Card>

      <Card style={{ gap: 12 }}>
        <Chips
          label={t("ltype.title")}
          value={loanType}
          onChange={setLoanType}
          options={(["upfront_interest", "interest_only", "standard"] as LoanType[]).map((v) => [v, t(`ltype.${v}` as Key)])}
        />
        <T variant="small" tone="muted">
          {t(`ltype.${loanType}_hint` as Key)}
        </T>
        {loanType !== "interest_only" && settings ? (
          <View style={{ gap: 12 }}>
            <Pressable onPress={() => setRulesOpen((o) => !o)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }} accessibilityRole="button">
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="label">{t("loans.rules_this_loan")}</T>
                <T variant="small" tone="muted">
                  {loanType === "standard" ? `${t(`method.${method}` as Key)}${okBases.length ? ` · ${t(`basis.${basis}` as Key)}` : ""} · ` : ""}
                  {orderLabel(order)}
                </T>
              </View>
              <Ionicons name={rulesOpen ? "chevron-up" : "chevron-down"} size={20} color={c.muted} />
            </Pressable>
            {rulesOpen ? (
              <>
                {loanType === "standard" ? (
                  <>
                    <Chips label={t("settings.interest_method")} value={method} onChange={setPickMethod} options={METHODS.map((m) => [m, t(`method.${m}` as Key)] as [string, string])} />
                    {okBases.length > 1 ? (
                      <Chips label={t("settings.rate_basis")} value={basis} onChange={setPickBasis} options={okBases.map((b) => [b, t(`basis.${b}` as Key)] as [string, string])} />
                    ) : null}
                  </>
                ) : null}
                <Chips label={t("loans.pay_order")} value={order} onChange={setPickOrder} options={ORDERS.map((o) => [o, orderLabel(o)] as [string, string])} />
                <T variant="small" tone="muted">
                  {t("loans.rules_this_loan_hint")}
                </T>
              </>
            ) : null}
          </View>
        ) : null}
      </Card>

      <Card style={{ gap: 14 }}>
        <Field label={`${t("loans.principal")} (₹)`} value={principal} onChangeText={setPrincipal} keyboardType="number-pad" big />
        {isFixed ? (
          <Field label={`${t("loans.fixed_total")} (₹)`} value={fixed} onChangeText={setFixed} keyboardType="number-pad" />
        ) : (
          <Field label={rateLabel} value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
        )}
        {loanType !== "interest_only" ? (
          <Chips label={t("loans.frequency")} value={freq} onChange={setFreq} options={(["daily", "weekly", "monthly"] as Freq[]).map((f) => [f, t(`freq.${f}` as Key)])} />
        ) : null}
        <Field label={loanType === "interest_only" ? t("ltype.months") : t("loans.installments")} value={count} onChangeText={setCount} keyboardType="number-pad" maxLength={4} />
        <Field label={`${t("loans.disbursed_on")} (YYYY-MM-DD)`} value={disbursed} onChangeText={setDisbursed} maxLength={10} keyboardType="numbers-and-punctuation" />
        <Field
          label={`${t("loans.first_due")} (YYYY-MM-DD)`}
          value={first}
          onChangeText={(v) => {
            setFirstTouched(true);
            setFirst(v);
          }}
          maxLength={10}
          keyboardType="numbers-and-punctuation"
        />
        <Field label={t("loans.number_auto")} value={loanNumber} onChangeText={setLoanNumber} autoCapitalize="characters" maxLength={40} placeholder="Auto" />
        <AgentPicker org={org} value={agent} onChange={setAgent} />
      </Card>

      {preview ? (
        <Card style={{ gap: 0 }}>
          <T variant="h2" style={{ marginBottom: 4 }}>
            {t("preview.title")}
          </T>
          {loanType === "upfront_interest" ? <KV first label={t("preview.interest_now")} value={formatPaise(preview.upfrontPaise)} /> : null}
          <KV first={loanType !== "upfront_interest"} label={t("preview.cash_to_give")} value={<T variant="money">{formatPaise(preview.cashPaise)}</T>} />
          {loanType === "interest_only" ? (
            <>
              <KV label={t("preview.monthly_interest")} value={`${formatPaise(preview.perInstalmentPaise)} × ${n}`} />
              <KV label={t("preview.last_payment")} value={formatPaise(preview.lastInstalmentPaise)} />
            </>
          ) : (
            <KV label={t("preview.per_instalment")} value={`${formatPaise(preview.perInstalmentPaise)} × ${n}`} />
          )}
          <KV label={t("preview.total_collect")} value={formatPaise(preview.totalCollectPaise)} />
          <KV label={t("preview.last_date")} value={formatDate(preview.lastDue)} />
        </Card>
      ) : null}

      {err ? <Msg text={err} /> : null}
      <Button title={t("loans.create")} onPress={create} busy={busy} big disabled={!approved} />
    </Screen>
  );
}

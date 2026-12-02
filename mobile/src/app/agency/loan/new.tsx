import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useAgency } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useData } from "@/lib/useData";
import { cleanSearch, errorCode, formatPaise, parseRupeesToPaise, todayIst } from "@/lib/format";
import { Button, Card, Chips, Field, List, Msg, Row, Screen, T } from "@/components/ui";
import { SearchBox, useDebounced } from "@/components/SearchBox";
import { AgentPicker } from "@/components/AgentPicker";

type Freq = "daily" | "weekly" | "monthly";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function plus(date: string, f: Freq): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = f === "monthly" ? new Date(Date.UTC(y, m, d)) : new Date(Date.UTC(y, m - 1, d + (f === "weekly" ? 7 : 1)));
  return dt.toISOString().slice(0, 10);
}

export default function NewLoan() {
  const params = useLocalSearchParams<{ borrower?: string }>();
  const { org } = useAgency();
  const { t, tErr } = useI18n();

  const { data: settings } = useData(async () => {
    const { data } = await supabase.from("organization_settings").select("financial_rules_status, interest_method, rate_basis").eq("organization_id", org).maybeSingle();
    return data as { financial_rules_status: string; interest_method: string | null; rate_basis: string | null } | null;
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

  useEffect(() => {
    if (!firstTouched && DATE_RE.test(disbursed)) setFirst(plus(disbursed, freq));
  }, [freq, disbursed, firstTouched]);

  const method = settings?.interest_method ?? "flat";
  const approved = settings?.financial_rules_status === "approved";
  const isFixed = method === "fixed_total";
  const pp = parseRupeesToPaise(principal);
  const fp = parseRupeesToPaise(fixed);
  const n = Number(count);
  // Only the fixed-total method can be previewed exactly; other methods are computed by the database.
  const perInstalment = isFixed && fp && Number.isInteger(n) && n > 0 ? Math.round(fp / n) : null;

  async function create() {
    setErr(null);
    if (!borrower) return setErr(t("err.borrower_not_found"));
    if (!loanNumber.trim()) return setErr(t("err.invalid_value"));
    if (pp === null || pp <= 0) return setErr(t("err.invalid_amount"));
    if (!Number.isInteger(n) || n < 1 || n > 1000) return setErr(t("err.invalid_installments"));
    if (!DATE_RE.test(disbursed) || !DATE_RE.test(first)) return setErr(t("err.invalid_value"));
    const r = rate.trim() === "" ? null : Number(rate);
    if (!isFixed && (r === null || !Number.isFinite(r) || r < 0 || r > 1000)) return setErr(t("err.invalid_rate"));
    if (isFixed && (fp === null || fp <= 0)) return setErr(t("err.invalid_amount"));
    setBusy(true);
    const { data, error } = await supabase.rpc("create_loan", {
      p_org: org,
      p_borrower: borrower.id,
      p_loan_number: loanNumber.trim(),
      p_principal_paise: pp,
      p_frequency: freq,
      p_installment_count: n,
      p_disbursed_on: disbursed,
      p_first_due_date: first,
      p_interest_rate_percent: isFixed ? null : r,
      p_fixed_total_paise: isFixed ? fp : null,
      p_assigned_agent_id: agent || null,
    });
    setBusy(false);
    if (error) return setErr(/fetch|network/i.test(error.message) ? t("m.no_internet") : tErr(errorCode(error)));
    router.replace({ pathname: "/agency/loan/[id]", params: { id: String(data) } });
  }

  return (
    <Screen keyboard>
      {settings && !approved ? <Msg text={t("dash.rules_pending")} tone="warn" /> : null}
      {settings && approved ? (
        <T tone="muted">
          {t("loans.rules_in_force")}: {t(`method.${method}` as Key)} / {t(`basis.${settings.rate_basis ?? "per_term"}` as Key)}
        </T>
      ) : null}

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

      <Card style={{ gap: 14 }}>
        <Field label={t("loans.number")} value={loanNumber} onChangeText={setLoanNumber} autoCapitalize="characters" maxLength={40} />
        <Field label={`${t("loans.principal")} (₹)`} value={principal} onChangeText={setPrincipal} keyboardType="decimal-pad" big />
        <Chips label={t("loans.frequency")} value={freq} onChange={setFreq} options={(["daily", "weekly", "monthly"] as Freq[]).map((f) => [f, t(`freq.${f}` as Key)])} />
        <Field label={t("loans.installments")} value={count} onChangeText={setCount} keyboardType="number-pad" maxLength={4} />
        {isFixed ? (
          <Field label={`${t("loans.fixed_total")} (₹)`} value={fixed} onChangeText={setFixed} keyboardType="decimal-pad" />
        ) : (
          <Field label={t("loans.rate")} value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
        )}
        {perInstalment ? <Msg tone="ok" text={t("m.per_instalment", { amount: formatPaise(perInstalment), n })} /> : null}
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
        <AgentPicker org={org} value={agent} onChange={setAgent} />
      </Card>
      {err ? <Msg text={err} /> : null}
      <Button title={t("loans.create")} onPress={create} busy={busy} big disabled={!approved} />
    </Screen>
  );
}

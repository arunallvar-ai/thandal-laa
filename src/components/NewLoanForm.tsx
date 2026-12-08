"use client";

import { useEffect, useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import type { ActionState } from "@/lib/action";
import { formatDate, formatPaise, parseRupeesToPaise } from "@/lib/money";
import { addPeriods, previewLoan, type Frequency, type LoanType } from "@/lib/loanPreview";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const METHODS = ["flat", "monthly_flat", "reducing_balance", "fixed_total"];
const BASES = ["per_term", "per_month", "per_year"];
// Common payment orders (first applied -> last), same as the phone app.
const ORDERS = ["penalty,interest,principal", "interest,principal,penalty", "interest,penalty,principal", "principal,interest,penalty"];
/** Rate bases each interest method accepts (same checks as the database). */
const basesFor = (m: string) => (m === "monthly_flat" ? ["per_month"] : m === "reducing_balance" ? ["per_month", "per_year"] : m === "fixed_total" ? [] : BASES);

interface Props {
  action: Action;
  today: string;
  defaultBorrower: string;
  borrowers: { id: string; full_name: string; mobile: string }[];
  agents: { user_id: string; full_name: string | null; email: string | null }[];
  settings: { interest_method: string | null; rate_basis: string | null; allocation_order: string[] | null } | null;
  /** Translated labels, keyed by i18n key. */
  L: Record<string, string>;
}

/** New-loan form with a live summary and per-loan rules, matching the phone app. */
export function NewLoanForm({ action, today, defaultBorrower, borrowers, agents, settings, L }: Props) {
  const [loanType, setLoanType] = useState<LoanType>("upfront_interest");
  const [principal, setPrincipal] = useState("");
  const [rate, setRate] = useState("");
  const [fixed, setFixed] = useState("");
  const [freq, setFreq] = useState<Frequency>("daily");
  const [count, setCount] = useState("");
  const [disbursed, setDisbursed] = useState(today);
  const [first, setFirst] = useState(addPeriods(today, "daily", 1));
  const [firstTouched, setFirstTouched] = useState(false);
  const [pickMethod, setPickMethod] = useState<string | null>(null);
  const [pickBasis, setPickBasis] = useState<string | null>(null);
  const [pickOrder, setPickOrder] = useState<string | null>(null);

  // Monthly-interest loans are always repaid monthly.
  const effFreq: Frequency = loanType === "interest_only" ? "monthly" : freq;
  useEffect(() => {
    if (!firstTouched && DATE_RE.test(disbursed)) setFirst(addPeriods(disbursed, effFreq, 1));
  }, [effFreq, disbursed, firstTouched]);

  const method = pickMethod ?? settings?.interest_method ?? "flat";
  const okBases = basesFor(method);
  const wantBasis = pickBasis ?? settings?.rate_basis ?? "per_term";
  const basis = okBases.length === 0 || okBases.includes(wantBasis) ? wantBasis : okBases[0];
  const order = pickOrder ?? (settings?.allocation_order ?? ["penalty", "interest", "principal"]).join(",");
  const orderLabel = (o: string) => o.split(",").map((x) => L[`alloc.${x}`]).join(" → ");
  const isFixed = loanType === "standard" && method === "fixed_total";
  const n = Number(count);
  const preview = previewLoan({
    type: loanType,
    principalPaise: parseRupeesToPaise(principal) ?? 0,
    ratePercent: rate.trim() === "" ? null : Number(rate),
    count: n,
    frequency: effFreq,
    firstDue: first,
    method,
    basis,
    fixedTotalPaise: parseRupeesToPaise(fixed),
  });
  const rateLabel = loanType === "upfront_interest" ? L["ltype.rate_upfront"] : loanType === "interest_only" ? L["ltype.rate_monthly"] : L["loans.rate"];
  const rulesSummary = `${loanType === "standard" ? `${L[`method.${method}`]}${okBases.length ? ` · ${L[`basis.${basis}`]}` : ""} · ` : ""}${orderLabel(order)}`;

  return (
    <div className="card">
      <ActionForm action={action} submit={L["loans.create"]}>
        <label>
          {L["loans.borrower"]}
          <select name="borrower" required defaultValue={defaultBorrower}>
            <option value="" disabled>
              —
            </option>
            {borrowers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.full_name} ({b.mobile})
              </option>
            ))}
          </select>
        </label>
        <label>
          {L["ltype.title"]}
          <select name="loan_type" value={loanType} onChange={(e) => setLoanType(e.target.value as LoanType)}>
            <option value="upfront_interest">{L["ltype.upfront_interest"]}</option>
            <option value="interest_only">{L["ltype.interest_only"]}</option>
            <option value="standard">{L["ltype.standard"]}</option>
          </select>
        </label>
        <p className="muted" style={{ margin: 0 }}>
          {L[`ltype.${loanType}_hint`]}
        </p>

        {loanType !== "interest_only" ? (
          <details>
            <summary>
              {L["loans.rules_this_loan"]}: <span className="muted">{rulesSummary}</span>
            </summary>
            {loanType === "standard" ? (
              <>
                <label>
                  {L["settings.interest_method"]}
                  <select value={method} onChange={(e) => setPickMethod(e.target.value)}>
                    {METHODS.map((m) => (
                      <option key={m} value={m}>
                        {L[`method.${m}`]}
                      </option>
                    ))}
                  </select>
                </label>
                {okBases.length > 1 ? (
                  <label>
                    {L["settings.rate_basis"]}
                    <select value={basis} onChange={(e) => setPickBasis(e.target.value)}>
                      {okBases.map((b) => (
                        <option key={b} value={b}>
                          {L[`basis.${b}`]}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </>
            ) : null}
            <label>
              {L["loans.pay_order"]}
              <select value={order} onChange={(e) => setPickOrder(e.target.value)}>
                {Array.from(new Set([order, ...ORDERS])).map((o) => (
                  <option key={o} value={o}>
                    {orderLabel(o)}
                  </option>
                ))}
              </select>
            </label>
            <p className="muted">{L["loans.rules_this_loan_hint"]}</p>
          </details>
        ) : null}
        {/* Sent only when the Admin changed them; otherwise the database uses the agency's rules. */}
        {loanType === "standard" && pickMethod ? <input type="hidden" name="interest_method" value={method} /> : null}
        {loanType === "standard" && (pickMethod || pickBasis) && okBases.length ? <input type="hidden" name="rate_basis" value={basis} /> : null}
        {loanType !== "interest_only" && pickOrder ? <input type="hidden" name="allocation_order" value={order} /> : null}

        <label>
          {L["loans.principal"]} (₹)
          <input name="principal" inputMode="numeric" required value={principal} onChange={(e) => setPrincipal(e.target.value)} />
        </label>
        {isFixed ? (
          <label>
            {L["loans.fixed_total"]} (₹)
            <input name="fixed_total" inputMode="numeric" required value={fixed} onChange={(e) => setFixed(e.target.value)} />
          </label>
        ) : (
          <label>
            {rateLabel}
            <input name="interest_rate_percent" inputMode="decimal" required={loanType !== "standard"} value={rate} onChange={(e) => setRate(e.target.value)} />
          </label>
        )}
        {loanType !== "interest_only" ? (
          <label>
            {L["loans.frequency"]}
            <select name="frequency" value={freq} onChange={(e) => setFreq(e.target.value as Frequency)}>
              <option value="daily">{L["freq.daily"]}</option>
              <option value="weekly">{L["freq.weekly"]}</option>
              <option value="monthly">{L["freq.monthly"]}</option>
            </select>
          </label>
        ) : (
          <input type="hidden" name="frequency" value="monthly" />
        )}
        <label>
          {loanType === "interest_only" ? L["ltype.months"] : L["loans.installments"]}
          <input name="installment_count" type="number" min={1} max={1000} required inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
        </label>
        <label>
          {L["loans.disbursed_on"]}
          <input name="disbursed_on" type="date" required value={disbursed} onChange={(e) => setDisbursed(e.target.value)} />
        </label>
        <label>
          {L["loans.first_due"]}
          <input
            name="first_due_date"
            type="date"
            required
            value={first}
            onChange={(e) => {
              setFirstTouched(true);
              setFirst(e.target.value);
            }}
          />
        </label>
        <label>
          {L["loans.number_auto"]}
          <input name="loan_number" maxLength={40} placeholder="Auto" />
        </label>
        <label>
          {L["borrowers.assigned_agent"]}
          <select name="assigned_agent_id" defaultValue="">
            <option value="">—</option>
            {agents.map((a) => (
              <option key={a.user_id} value={a.user_id}>
                {a.full_name || a.email}
              </option>
            ))}
          </select>
        </label>

        {preview ? (
          <div className="card preview-card" aria-live="polite">
            <h2>{L["preview.title"]}</h2>
            <dl>
              {loanType === "upfront_interest" ? (
                <>
                  <dt>{L["preview.interest_now"]}</dt>
                  <dd>{formatPaise(preview.upfrontPaise)}</dd>
                </>
              ) : null}
              <dt>{L["preview.cash_to_give"]}</dt>
              <dd>{formatPaise(preview.cashPaise)}</dd>
              {loanType === "interest_only" ? (
                <>
                  <dt>{L["preview.monthly_interest"]}</dt>
                  <dd>
                    {formatPaise(preview.perInstalmentPaise)} × {n}
                  </dd>
                  <dt>{L["preview.last_payment"]}</dt>
                  <dd>{formatPaise(preview.lastInstalmentPaise)}</dd>
                </>
              ) : (
                <>
                  <dt>{L["preview.per_instalment"]}</dt>
                  <dd>
                    {formatPaise(preview.perInstalmentPaise)} × {n}
                  </dd>
                </>
              )}
              <dt>{L["preview.total_collect"]}</dt>
              <dd>{formatPaise(preview.totalCollectPaise)}</dd>
              <dt>{L["preview.last_date"]}</dt>
              <dd>{formatDate(preview.lastDue)}</dd>
            </dl>
          </div>
        ) : null}
      </ActionForm>
    </div>
  );
}

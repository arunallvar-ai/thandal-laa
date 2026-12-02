"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import type { ActionState } from "@/lib/action";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

export interface CollectLabels {
  amount: string;
  method: string;
  reference: string;
  notes: string;
  submit: string;
  backdate: string;
  collectedAt: string;
  backdateReason: string;
  methods: Record<string, string>;
  /** When set, the form shows the current date and time (India) that the payment will be saved with. */
  when?: string;
  whenAuto?: string;
  extra?: string;
}

interface Props {
  action: Action;
  loanId: string;
  suggestedAmount: string;
  isAdmin: boolean;
  labels: CollectLabels;
  onSuccess?: (message: string) => void;
}

const nowIst = () =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date());

/** Live "now" clock so the collector sees the date and time that will be stored (the server stamps the real time). */
function NowClock() {
  const [now, setNow] = useState("");
  useEffect(() => {
    setNow(nowIst());
    const id = setInterval(() => setNow(nowIst()), 15000);
    return () => clearInterval(id);
  }, []);
  return <>{now}</>;
}

/**
 * Fast collection entry. One idempotency key is created per entry and kept across retries, so a double tap,
 * a timeout-then-retry or a flaky connection can never post the same payment twice. A new key is created
 * only after the server confirms success.
 */
export function CollectForm({ action, loanId, suggestedAmount, isAdmin, labels, onSuccess }: Props) {
  const [state, formAction, pending] = useActionState(action, { ok: false } as ActionState);
  const [key, setKey] = useState("");
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    setKey(crypto.randomUUID());
  }, []);

  useEffect(() => {
    if (state.ok) {
      ref.current?.reset();
      setKey(crypto.randomUUID());
      onSuccess?.(state.message ?? "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || !key) return;
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }

  return (
    <form ref={ref} onSubmit={onSubmit} className="form">
      <input type="hidden" name="loan" value={loanId} />
      <input type="hidden" name="idempotency_key" value={key} />
      <label>
        {labels.amount}
        <input name="amount" inputMode="decimal" autoComplete="off" required defaultValue={suggestedAmount} className="big" />
      </label>
      {labels.when ? (
        <div className="whenrow">
          <span className="muted">{labels.when}</span>
          <strong>
            <NowClock />
          </strong>
          {labels.whenAuto ? <span className="badge ok">{labels.whenAuto}</span> : null}
        </div>
      ) : null}
      <fieldset className="chips">
        <legend>{labels.method}</legend>
        {Object.entries(labels.methods).map(([v, l]) => (
          <label key={v}>
            <input type="radio" name="method" value={v} defaultChecked={v === "cash"} />
            <span>{l}</span>
          </label>
        ))}
      </fieldset>
      <details className="extra">
        <summary>{labels.extra ?? `${labels.reference} / ${labels.notes}`}</summary>
        <div className="form">
          <label>
            {labels.reference}
            <input name="reference" autoComplete="off" maxLength={100} />
          </label>
          <label>
            {labels.notes}
            <input name="notes" autoComplete="off" maxLength={300} />
          </label>
        </div>
      </details>
      {isAdmin ? (
        <details className="backdate">
          <summary>{labels.backdate}</summary>
          <label>
            {labels.collectedAt}
            <input type="datetime-local" name="collected_at" />
          </label>
          <label>
            {labels.backdateReason}
            <input name="backdate_reason" maxLength={200} />
          </label>
        </details>
      ) : null}
      {state.error ? (
        <p role="alert" className="msg error">
          {state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p role="status" className="msg ok">
          {state.message}
        </p>
      ) : null}
      <button type="submit" className="btn primary big" disabled={pending || !key}>
        {pending ? "…" : labels.submit}
      </button>
    </form>
  );
}

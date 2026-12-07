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
}

interface Props {
  action: Action;
  loanId: string;
  suggestedAmount: string;
  isAdmin: boolean;
  labels: CollectLabels;
}

/**
 * Fast collection entry. One idempotency key is created per entry and kept across retries, so a double tap,
 * a timeout-then-retry or a flaky connection can never post the same payment twice. A new key is created
 * only after the server confirms success.
 */
export function CollectForm({ action, loanId, suggestedAmount, isAdmin, labels }: Props) {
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
    }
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
      {/* Same field name and values as the old <select>, shown as large tap targets. */}
      <div role="radiogroup" aria-label={labels.method}>
        <div className="group-label" style={{ marginBottom: 6 }}>
          {labels.method}
        </div>
        <div className="tiles">
          {Object.entries(labels.methods).map(([v, l]) => (
            <label key={v}>
              <input type="radio" name="method" value={v} defaultChecked={v === "cash"} required />
              {l}
            </label>
          ))}
        </div>
      </div>
      <label>
        {labels.reference}
        <input name="reference" autoComplete="off" maxLength={100} />
      </label>
      <label>
        {labels.notes}
        <input name="notes" autoComplete="off" maxLength={300} />
      </label>
      {isAdmin ? (
        <fieldset>
          <legend>{labels.backdate}</legend>
          <label>
            {labels.collectedAt}
            <input type="datetime-local" name="collected_at" />
          </label>
          <label>
            {labels.backdateReason}
            <input name="backdate_reason" maxLength={200} />
          </label>
        </fieldset>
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

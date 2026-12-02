"use client";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { ActionState } from "@/lib/action";
import { formatPaise } from "@/lib/money";
import { FileUploadField } from "@/components/FileUploadField";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

export interface SettlementItem {
  id: string;
  label: string;
  amount_paise: number;
}

interface Props {
  action: Action;
  orgId: string;
  items: SettlementItem[];
  labels: {
    pick: string;
    total: string;
    amount: string;
    method: string;
    reference: string;
    remarks: string;
    evidence: string;
    uploaded: string;
    uploadError: string;
    submit: string;
    none: string;
    methods: Record<string, string>;
  };
}

/** Agent hands collected money to the Admin. Amount defaults to the exact sum of the selected collections. */
export function SettlementForm({ action, orgId, items, labels }: Props) {
  const [state, formAction, pending] = useActionState(action, { ok: false } as ActionState);
  const [selected, setSelected] = useState<string[]>([]);
  const [key, setKey] = useState("");
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    setKey(crypto.randomUUID());
  }, []);
  useEffect(() => {
    if (state.ok) {
      ref.current?.reset();
      setSelected([]);
      setKey(crypto.randomUUID());
    }
  }, [state]);

  const total = useMemo(() => items.filter((i) => selected.includes(i.id)).reduce((s, i) => s + i.amount_paise, 0), [items, selected]);
  const totalRupees = useMemo(() => `${Math.floor(total / 100)}.${String(total % 100).padStart(2, "0")}`, [total]);

  if (items.length === 0) return <p className="muted">{labels.none}</p>;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || !key || selected.length === 0) return;
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }

  return (
    <form ref={ref} onSubmit={onSubmit} className="form">
      <input type="hidden" name="idempotency_key" value={key} />
      <fieldset>
        <legend>{labels.pick}</legend>
        {items.map((i) => (
          <label key={i.id} className="check">
            <input
              type="checkbox"
              name="collection"
              value={i.id}
              checked={selected.includes(i.id)}
              onChange={(e) => setSelected((s) => (e.target.checked ? [...s, i.id] : s.filter((x) => x !== i.id)))}
            />
            <span>
              {i.label} — {formatPaise(i.amount_paise)}
            </span>
          </label>
        ))}
      </fieldset>
      <p>
        <strong>{labels.total}:</strong> {formatPaise(total)}
      </p>
      <label>
        {labels.amount}
        <input name="amount" inputMode="decimal" required key={totalRupees} defaultValue={selected.length ? totalRupees : ""} />
      </label>
      <label>
        {labels.method}
        <select name="method" defaultValue="cash">
          {Object.entries(labels.methods).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label>
        {labels.reference}
        <input name="reference" maxLength={100} />
      </label>
      <label>
        {labels.remarks}
        <input name="remarks" maxLength={300} />
      </label>
      <FileUploadField name="evidence_path" bucket="settlement-evidence" orgId={orgId} perUser label={labels.evidence} uploadedLabel={labels.uploaded} errorLabel={labels.uploadError} />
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
      <button type="submit" className="btn primary" disabled={pending || !key || selected.length === 0}>
        {pending ? "…" : labels.submit}
      </button>
    </form>
  );
}

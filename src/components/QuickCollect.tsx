"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ActionState } from "@/lib/action";
import type { CollectTarget } from "@/app/actions/business";
import { formatDate, formatPaise } from "@/lib/money";
import { CollectForm, type CollectLabels } from "./CollectForm";

type Search = (q: string) => Promise<{ ok: boolean; items: CollectTarget[] }>;
type RecordAction = (prev: ActionState, fd: FormData) => Promise<ActionState>;

export interface QuickLabels {
  title: string;
  placeholder: string;
  searching: string;
  noMatch: string;
  error: string;
  pick: string;
  due: string;
  outstanding: string;
  nextDue: string;
  overdue: string;
  change: string;
  next: string;
}

interface Props {
  search: Search;
  record: RecordAction;
  isAdmin: boolean;
  /** Loan chosen elsewhere (e.g. tapping Collect in the due list). */
  initial?: CollectTarget | null;
  labels: QuickLabels;
  collectLabels: CollectLabels;
}

const toRupees = (paise: number) => (paise > 0 ? `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}` : "");

/**
 * Home-screen collection: type a name or mobile, pick the loan, the amount due is filled in, date/time is automatic.
 * The payment is posted by the same record_collection path as the loan page (idempotent, atomic).
 */
export function QuickCollect({ search, record, isAdmin, initial, labels, collectLabels }: Props) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<CollectTarget[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<CollectTarget | null>(initial ?? null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const seq = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (picked) return;
    const term = q.trim();
    if (term.length < 2) {
      setItems(null);
      return;
    }
    const mine = ++seq.current;
    const id = setTimeout(() => {
      start(async () => {
        const r = await search(term);
        if (mine !== seq.current) return;
        setFailed(!r.ok);
        setItems(r.items);
        // One match only: select it straight away.
        if (r.ok && r.items.length === 1) setPicked(r.items[0]);
      });
    }, 300);
    return () => clearTimeout(id);
  }, [q, picked, search]);

  function reset() {
    seq.current++;
    setPicked(null);
    setItems(null);
    setDone(null);
    setQ("");
    // Drop ?collect=… so a refresh does not reopen the same loan.
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
    requestAnimationFrame(() => input.current?.focus());
  }

  function change() {
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
    setPicked(null);
    setDone(null);
  }

  return (
    <section className="card quick" aria-label={labels.title}>
      <h2 className="cardtitle">{labels.title}</h2>
      {!picked ? (
        <>
          <input
            ref={input}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={labels.placeholder}
            aria-label={labels.placeholder}
            autoComplete="off"
            enterKeyHint="search"
            className="searchbox"
          />
          {pending && !items ? <p className="muted hint">{labels.searching}</p> : null}
          {failed ? <p className="msg error hint">{labels.error}</p> : null}
          {items && items.length === 0 && !failed ? <p className="muted hint">{labels.noMatch}</p> : null}
          {items && items.length > 1 ? (
            <>
              <p className="muted hint">{labels.pick}</p>
              <ul className="picklist">
                {items.map((it) => (
                  <li key={it.loanId}>
                    <button type="button" onClick={() => setPicked(it)}>
                      <span className="who">
                        <strong>{it.borrowerName}</strong>
                        <span className="muted">
                          {it.borrowerMobile} · {it.loanNumber}
                        </span>
                      </span>
                      <span className="amt">
                        {formatPaise(it.duePaise)}
                        {it.isOverdue ? <span className="badge danger">{labels.overdue}</span> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : (
        <>
          <div className="picked">
            <div>
              <strong>{picked.borrowerName}</strong>
              <div className="muted">
                {picked.borrowerMobile} · {picked.loanNumber}
              </div>
            </div>
            {done === null ? (
              <button type="button" className="btn secondary small" onClick={change}>
                {labels.change}
              </button>
            ) : null}
          </div>
          {done === null ? (
            <dl className="kv compact">
              <div>
                <dt>{labels.due}</dt>
                <dd>
                  {formatPaise(picked.duePaise)} {picked.isOverdue ? <span className="badge danger">{labels.overdue}</span> : null}
                </dd>
              </div>
              <div>
                <dt>{labels.outstanding}</dt>
                <dd>{formatPaise(picked.outstandingPaise)}</dd>
              </div>
              {picked.nextDueDate ? (
                <div>
                  <dt>{labels.nextDue}</dt>
                  <dd>{formatDate(picked.nextDueDate)}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
          {done !== null ? (
            <div className="donebox" role="status">
              <span className="tick" aria-hidden="true">
                ✓
              </span>
              <p>{done}</p>
              <button type="button" className="btn big block" onClick={reset}>
                {labels.next}
              </button>
            </div>
          ) : (
            <CollectForm
              key={picked.loanId}
              action={record}
              loanId={picked.loanId}
              suggestedAmount={toRupees(picked.duePaise)}
              isAdmin={isAdmin}
              labels={collectLabels}
              onSuccess={(m) => setDone(m)}
            />
          )}
        </>
      )}
    </section>
  );
}

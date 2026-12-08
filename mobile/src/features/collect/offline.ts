import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { supabase } from "@/lib/supabase";
import { errorCode } from "@/lib/format";

/**
 * Offline-safe collection entry.
 *
 * Every payment gets an idempotency key and a collected-at time when the agent taps "Record payment". The same key,
 * time and amount are sent on every retry, so the database (record_collection) either stores it once or replays the
 * first result: a weak signal can never create a double payment. If there is no signal, the payment waits in this
 * queue on the phone and is sent automatically when the connection returns.
 */
export interface PendingPayment {
  key: string;
  org: string;
  loanId: string;
  amountPaise: number;
  method: string;
  reference: string | null;
  notes: string | null;
  collectedAt: string;
  borrowerName: string;
  loanNumber: string;
  /** Set when the server refused it (not a network problem); needs a person to look at it. */
  error?: string;
}

export type RecordResult =
  | { status: "saved"; outstandingPaise: number; loanClosed: boolean; replayed: boolean }
  | { status: "queued" }
  | { status: "error"; code: string };

const STORE = "pending-payments";
let items: PendingPayment[] = [];
let loaded = false;
let flushing = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}
async function load() {
  if (loaded) return;
  try {
    const raw = await AsyncStorage.getItem(STORE);
    items = raw ? (JSON.parse(raw) as PendingPayment[]) : [];
  } catch {
    items = [];
  }
  loaded = true;
  emit();
}
async function save() {
  await AsyncStorage.setItem(STORE, JSON.stringify(items)).catch(() => undefined);
  emit();
}

function isNetworkError(e: { message?: string; code?: string } | null): boolean {
  if (!e) return false;
  if (e.code && e.code !== "") return false;
  return /network|fetch|timeout|abort|offline|connection/i.test(e.message ?? "");
}

async function send(p: PendingPayment) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    return await supabase
      .rpc("record_collection", {
        p_org: p.org,
        p_loan: p.loanId,
        p_amount_paise: p.amountPaise,
        p_method: p.method,
        p_idempotency_key: p.key,
        p_reference: p.reference,
        p_notes: p.notes,
        p_collected_at: p.collectedAt,
        p_backdate_reason: null,
      })
      .abortSignal(ctrl.signal);
  } catch (e) {
    return { data: null, error: { message: String((e as Error)?.message ?? "network"), code: "" } };
  } finally {
    clearTimeout(timer);
  }
}

/** Record a payment now, or queue it when offline. */
export async function recordPayment(p: Omit<PendingPayment, "error">): Promise<RecordResult> {
  await load();
  const { data, error } = await send(p);
  if (error) {
    if (isNetworkError(error)) {
      if (!items.some((i) => i.key === p.key)) items.push(p);
      await save();
      return { status: "queued" };
    }
    return { status: "error", code: errorCode(error) };
  }
  const r = (data ?? {}) as { outstanding_paise?: number; loan_closed?: boolean; replayed?: boolean };
  return { status: "saved", outstandingPaise: Number(r.outstanding_paise ?? 0), loanClosed: Boolean(r.loan_closed), replayed: Boolean(r.replayed) };
}

/** Try to send every waiting payment. Stops at the first network failure. */
export async function flushPending(): Promise<number> {
  await load();
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const p of [...items]) {
      if (p.error) continue;
      const { error } = await send(p);
      if (error && isNetworkError(error)) break;
      if (error) {
        items = items.map((i) => (i.key === p.key ? { ...i, error: errorCode(error) } : i));
      } else {
        items = items.filter((i) => i.key !== p.key);
        sent++;
      }
      await save();
    }
  } finally {
    flushing = false;
  }
  return sent;
}

export async function discardPending(key: string) {
  await load();
  items = items.filter((i) => i.key !== key);
  await save();
}

export async function retryPending(key: string) {
  await load();
  items = items.map((i) => (i.key === key ? { ...i, error: undefined } : i));
  await save();
  await flushPending();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  load();
  return () => listeners.delete(cb);
}

export function usePending(): PendingPayment[] {
  return useSyncExternalStore(
    subscribe,
    () => items,
    () => items,
  );
}

/** Mount once: sends waiting payments when the signal comes back or the app returns to the foreground. */
export function useAutoFlush(onSent?: (n: number) => void) {
  useEffect(() => {
    const run = () =>
      flushPending().then((n) => {
        if (n > 0) onSent?.(n);
      });
    run();
    const unNet = NetInfo.addEventListener((s) => {
      if (s.isConnected) run();
    });
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") run();
    });
    const timer = setInterval(run, 60000);
    return () => {
      unNet();
      sub.remove();
      clearInterval(timer);
    };
  }, [onSent]);
}

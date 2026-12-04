import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { cleanSearch, todayIst } from "@/lib/format";

export interface CollectTarget {
  loanId: string;
  loanNumber: string;
  borrowerId: string;
  borrowerName: string;
  borrowerMobile: string;
  outstandingPaise: number;
  /** Unpaid instalments due up to today; if none, the next instalment. A suggestion: the database allocates. */
  duePaise: number;
  nextDueDate: string | null;
  isOverdue: boolean;
}

const COLS = "id, loan_number, agency_borrower_id, borrower_name, borrower_mobile, outstanding_paise, next_due_date, is_overdue";

type Row = {
  id: string;
  loan_number: string;
  agency_borrower_id: string;
  borrower_name: string;
  borrower_mobile: string;
  outstanding_paise: number;
  next_due_date: string | null;
  is_overdue: boolean;
};

function base(org: string, agentId: string | null) {
  let q = supabase.from("loan_overview").select(COLS).eq("organization_id", org).eq("status", "active");
  if (agentId) q = q.eq("assigned_agent_id", agentId);
  return q;
}

async function withDue(rows: Row[]): Promise<CollectTarget[]> {
  if (rows.length === 0) return [];
  const { data: inst } = await supabase
    .from("loan_installments")
    .select("loan_id, due_date, principal_due_paise, interest_due_paise, principal_paid_paise, interest_paid_paise")
    .in(
      "loan_id",
      rows.map((r) => r.id),
    )
    .order("seq");
  const today = todayIst();
  const due = new Map<string, { upTo: number; next: number }>();
  for (const i of (inst ?? []) as { loan_id: string; due_date: string; principal_due_paise: number; interest_due_paise: number; principal_paid_paise: number; interest_paid_paise: number }[]) {
    const left = Number(i.principal_due_paise) + Number(i.interest_due_paise) - Number(i.principal_paid_paise) - Number(i.interest_paid_paise);
    if (left <= 0) continue;
    const d = due.get(i.loan_id) ?? { upTo: 0, next: 0 };
    if (i.due_date <= today) d.upTo += left;
    else if (d.next === 0) d.next = left;
    due.set(i.loan_id, d);
  }
  return rows.map((r) => {
    const d = due.get(r.id);
    return {
      loanId: r.id,
      loanNumber: r.loan_number,
      borrowerId: r.agency_borrower_id,
      borrowerName: r.borrower_name,
      borrowerMobile: r.borrower_mobile,
      outstandingPaise: Number(r.outstanding_paise),
      duePaise: d ? d.upTo || d.next : 0,
      nextDueDate: r.next_due_date,
      isOverdue: r.is_overdue,
    };
  });
}

/** Agents only see loans assigned to them (agentId); admins pass null. RLS also applies. */
export async function searchTargets(org: string, agentId: string | null, raw: string): Promise<CollectTarget[]> {
  const q = cleanSearch(raw);
  if (q.length < 2) return [];
  const { data, error } = await base(org, agentId).or(`borrower_name.ilike.%${q}%,borrower_mobile.ilike.%${q}%,loan_number.ilike.%${q}%`).order("borrower_name").limit(15);
  if (error) throw new Error(error.message);
  return withDue((data ?? []) as Row[]);
}

export async function targetById(org: string, agentId: string | null, loanId: string): Promise<CollectTarget | null> {
  const { data, error } = await base(org, agentId).eq("id", loanId).limit(1);
  if (error) throw new Error(error.message);
  return (await withDue((data ?? []) as Row[]))[0] ?? null;
}

/** Today's route: loans due today or earlier. Cached on the phone so the agent can still collect without signal. */
export async function dueToday(org: string, agentId: string | null): Promise<{ items: CollectTarget[]; cachedAt: string | null }> {
  const key = `due:${org}:${agentId ?? "all"}`;
  try {
    const { data, error } = await base(org, agentId).lte("next_due_date", todayIst()).order("next_due_date").limit(100);
    if (error) throw new Error(error.message);
    const items = await withDue((data ?? []) as Row[]);
    await AsyncStorage.setItem(key, JSON.stringify({ items, at: new Date().toISOString() })).catch(() => undefined);
    return { items, cachedAt: null };
  } catch (e) {
    const raw = await AsyncStorage.getItem(key).catch(() => null);
    if (raw) {
      const c = JSON.parse(raw) as { items: CollectTarget[]; at: string };
      return { items: c.items, cachedAt: c.at };
    }
    throw e;
  }
}

/** Dashboard numbers (cached for offline). */
export async function dashboard(org: string, isAdmin: boolean): Promise<Record<string, number>> {
  const key = `dash:${org}:${isAdmin ? "a" : "g"}`;
  try {
    const { data, error } = await supabase.rpc(isAdmin ? "admin_dashboard" : "agent_dashboard", { p_org: org });
    if (error) throw new Error(error.message);
    await AsyncStorage.setItem(key, JSON.stringify(data ?? {})).catch(() => undefined);
    return (data ?? {}) as Record<string, number>;
  } catch (e) {
    const raw = await AsyncStorage.getItem(key).catch(() => null);
    if (raw) return JSON.parse(raw) as Record<string, number>;
    throw e;
  }
}

/** Opaque target passed between screens as route params (works offline). */
export function targetParams(t: CollectTarget): Record<string, string> {
  return { id: t.loanId, data: JSON.stringify(t) };
}

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { fail, failKey, str, strOrNull, UUID_RE, type ActionState } from "@/lib/action";
import { getT } from "@/lib/i18n/server";
import { formatPaise, parseRupeesToPaise } from "@/lib/money";
import { cleanSearch, todayIst } from "@/lib/dates";

const METHODS = ["cash", "upi", "bank_transfer", "cheque", "other"] as const;
const FREQUENCIES = ["daily", "weekly", "monthly"] as const;
const LOAN_STATUSES = ["active", "closed", "cancelled", "written_off"] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOCATION_PARTS = ["penalty", "interest", "principal"];
const PROOF_TYPES = ["aadhaar", "voter_id", "pan", "ration_card", "driving_licence", "other"];
const METHODS_INTEREST = ["flat", "monthly_flat", "reducing_balance", "fixed_total"];
const BASES = ["per_term", "per_month", "per_year"];

function proofType(fd: FormData): string {
  const v = str(fd, "id_proof_type");
  return PROOF_TYPES.includes(v) ? v : "other";
}

async function ctx() {
  const session = await getSession();
  if (!session || !session.active) return null;
  const supabase = await createClient();
  return { supabase, org: session.active.organization_id, role: session.active.role, userId: session.userId };
}

function refresh() {
  revalidatePath("/app", "layout");
}

/* ---------------- agency ---------------- */

export async function updateAgencyAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const name = str(fd, "name");
  if (name.length < 2) return failKey("name_required");
  const lang = str(fd, "language");
  const { error } = await c.supabase.rpc("update_organization", {
    p_org: c.org,
    p_name: name,
    p_address: strOrNull(fd, "address"),
    p_phone: strOrNull(fd, "phone"),
    p_email: strOrNull(fd, "email"),
    p_language: lang === "ta" ? "ta" : "en",
    p_logo_path: strOrNull(fd, "logo_path"),
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("common.saved") };
}

export async function updateSettingsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const settings: Record<string, unknown> = {};

  const method = str(fd, "interest_method");
  if (method) settings.interest_method = method;
  const basis = str(fd, "rate_basis");
  if (basis) settings.rate_basis = basis;
  const advance = str(fd, "advance_policy");
  if (advance) settings.advance_policy = advance;

  const order = [str(fd, "alloc1"), str(fd, "alloc2"), str(fd, "alloc3")];
  if (order.some((o) => o !== "")) {
    const valid = order.length === 3 && new Set(order).size === 3 && ALLOCATION_PARTS.every((p) => order.includes(p));
    if (!valid) return failKey("allocation_invalid");
    settings.allocation_order = order;
  }

  const grace = Number(str(fd, "overdue_grace_days") || "0");
  if (!Number.isInteger(grace) || grace < 0 || grace > 365) return failKey("invalid_value");
  settings.overdue_grace_days = grace;
  const prefix = str(fd, "loan_number_prefix").toUpperCase();
  if (prefix && !/^[A-Z0-9]{1,6}$/.test(prefix)) return failKey("invalid_value");
  settings.loan_number_prefix = prefix;
  settings.agent_can_register_borrowers = fd.get("agent_can_register_borrowers") === "on";
  settings.agent_can_add_penalties = fd.get("agent_can_add_penalties") === "on";

  const status = str(fd, "financial_rules_status");
  if (status === "approved" || status === "pending") settings.financial_rules_status = status;

  const { error } = await c.supabase.rpc("update_org_settings", {
    p_org: c.org,
    p_settings: settings,
    p_reason: strOrNull(fd, "reason"),
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("common.saved") };
}

export async function addAgentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const email = str(fd, "email").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return failKey("invalid_email");
  const role = str(fd, "role") === "admin" ? "admin" : "agent";
  const { error } = await c.supabase.rpc("add_member_by_email", { p_org: c.org, p_email: email, p_role: role });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("agents.added") };
}

export async function setMemberStatusAction(fd: FormData): Promise<void> {
  const c = await ctx();
  if (!c) return;
  const user = str(fd, "user");
  const status = str(fd, "status") === "inactive" ? "inactive" : "active";
  if (!UUID_RE.test(user)) return;
  await c.supabase.rpc("set_member_status", { p_org: c.org, p_user: user, p_status: status });
  refresh();
}

/* ---------------- borrowers ---------------- */

export async function registerBorrowerAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const name = str(fd, "full_name");
  const mobile = str(fd, "mobile");
  if (name.length < 2) return failKey("name_required");
  if (!mobile) return failKey("invalid_mobile");

  const lat = strOrNull(fd, "latitude");
  const lng = strOrNull(fd, "longitude");
  const latN = lat === null ? null : Number(lat);
  const lngN = lng === null ? null : Number(lng);
  if ((latN === null) !== (lngN === null)) return failKey("invalid_value");
  if (latN !== null && (!Number.isFinite(latN) || latN < -90 || latN > 90)) return failKey("invalid_value");
  if (lngN !== null && (!Number.isFinite(lngN) || lngN < -180 || lngN > 180)) return failKey("invalid_value");

  const referredId = strOrNull(fd, "referred_by_borrower_id");
  const agentId = strOrNull(fd, "assigned_agent_id");
  if ((referredId && !UUID_RE.test(referredId)) || (agentId && !UUID_RE.test(agentId))) return failKey("invalid_value");

  const { data, error } = await c.supabase.rpc("register_borrower", {
    p_org: c.org,
    p_full_name: name,
    p_mobile: mobile,
    p_house: strOrNull(fd, "house"),
    p_street: strOrNull(fd, "street"),
    p_village: strOrNull(fd, "village"),
    p_latitude: latN,
    p_longitude: lngN,
    p_gps_captured_at: latN === null ? null : strOrNull(fd, "gps_captured_at"),
    p_photo_path: strOrNull(fd, "photo_path"),
    p_referred_by_text: strOrNull(fd, "referred_by_text"),
    p_referred_by_borrower_id: referredId,
    p_assigned_agent_id: c.role === "admin" ? agentId : null,
    p_id_proof_path: strOrNull(fd, "id_proof_path"),
    p_id_proof_type: strOrNull(fd, "id_proof_path") ? proofType(fd) : null,
  });
  if (error) return fail(error);
  refresh();
  redirect(`/app/borrowers/${String(data)}`);
}

export async function updateBorrowerAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const id = str(fd, "borrower");
  if (!UUID_RE.test(id)) return failKey("invalid_value");
  const agentId = strOrNull(fd, "assigned_agent_id");
  if (agentId && !UUID_RE.test(agentId)) return failKey("invalid_value");
  const status = str(fd, "status");
  const { error } = await c.supabase.rpc("update_borrower", {
    p_org: c.org,
    p_borrower: id,
    p_full_name: strOrNull(fd, "full_name"),
    p_house: strOrNull(fd, "house"),
    p_street: strOrNull(fd, "street"),
    p_village: strOrNull(fd, "village"),
    p_photo_path: strOrNull(fd, "photo_path"),
    p_referred_by_text: strOrNull(fd, "referred_by_text"),
    p_assigned_agent_id: agentId,
    p_status: status === "active" || status === "inactive" ? status : null,
    p_id_proof_path: strOrNull(fd, "id_proof_path"),
    p_id_proof_type: strOrNull(fd, "id_proof_path") || fd.get("has_id_proof") === "1" ? proofType(fd) : null,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("common.saved") };
}

/* ---------------- loans ---------------- */

export async function createLoanAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const borrower = str(fd, "borrower");
  if (!UUID_RE.test(borrower)) return failKey("borrower_not_found");
  const loanType = str(fd, "loan_type") || "standard";
  if (!["standard", "upfront_interest", "interest_only"].includes(loanType)) return failKey("invalid_loan_type");
  // Empty loan number: the database assigns the agency's next number (e.g. SM-0007).
  const loanNumber = str(fd, "loan_number");
  if (loanNumber.length > 40) return failKey("invalid_value");
  const principal = parseRupeesToPaise(str(fd, "principal"));
  if (principal === null || principal <= 0) return failKey("invalid_amount");
  // Monthly-interest loans are always repaid monthly.
  const frequency = loanType === "interest_only" ? "monthly" : str(fd, "frequency");
  if (!(FREQUENCIES as readonly string[]).includes(frequency)) return failKey("invalid_value");
  const count = Number(str(fd, "installment_count"));
  if (!Number.isInteger(count) || count < 1 || count > 1000) return failKey("invalid_installments");
  const disbursed = str(fd, "disbursed_on");
  const first = str(fd, "first_due_date");
  if (!DATE_RE.test(disbursed) || !DATE_RE.test(first)) return failKey("invalid_value");

  const rateText = str(fd, "interest_rate_percent");
  const rate = rateText === "" ? null : Number(rateText);
  if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 1000)) return failKey("invalid_rate");
  if (loanType !== "standard" && rate === null) return failKey("invalid_rate");
  const fixedText = loanType === "standard" ? str(fd, "fixed_total") : "";
  const fixed = fixedText === "" ? null : parseRupeesToPaise(fixedText);
  if (fixedText !== "" && fixed === null) return failKey("invalid_amount");
  const agent = strOrNull(fd, "assigned_agent_id");
  if (agent && !UUID_RE.test(agent)) return failKey("invalid_agent");
  // Optional per-loan rules (empty = the agency's rules).
  const im = str(fd, "interest_method");
  const rb = str(fd, "rate_basis");
  const ord = str(fd, "allocation_order");
  if ((im && !METHODS_INTEREST.includes(im)) || (rb && !BASES.includes(rb))) return failKey("invalid_value");
  const order = ord ? ord.split(",") : null;
  if (order && (order.length !== 3 || new Set(order).size !== 3 || !ALLOCATION_PARTS.every((p) => order.includes(p)))) return failKey("allocation_invalid");

  const { data, error } = await c.supabase.rpc("create_loan", {
    p_org: c.org,
    p_borrower: borrower,
    p_loan_number: loanNumber || null,
    p_principal_paise: principal,
    p_frequency: frequency,
    p_installment_count: count,
    p_disbursed_on: disbursed,
    p_first_due_date: first,
    p_interest_rate_percent: loanType === "standard" && im === "fixed_total" ? null : rate,
    p_fixed_total_paise: fixed,
    p_assigned_agent_id: agent,
    p_loan_type: loanType,
    p_interest_method: loanType === "standard" && im ? im : null,
    p_rate_basis: loanType === "standard" && rb ? rb : null,
    p_allocation_order: loanType === "interest_only" ? null : order,
  });
  if (error) return fail(error);
  refresh();
  redirect(`/app/loans/${String(data)}`);
}

export async function setLoanStatusAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const loan = str(fd, "loan");
  const to = str(fd, "to");
  if (!UUID_RE.test(loan) || !(LOAN_STATUSES as readonly string[]).includes(to)) return failKey("invalid_value");
  const { error } = await c.supabase.rpc("set_loan_status", {
    p_loan: loan,
    p_to: to,
    p_reason: str(fd, "reason"),
    p_authorize_balance: fd.get("authorize_balance") === "on",
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("common.saved") };
}

/* ---------------- collections ---------------- */

export interface CollectTarget {
  loanId: string;
  loanNumber: string;
  borrowerName: string;
  borrowerMobile: string;
  outstandingPaise: number;
  /** Unpaid instalments due up to today; if none, the next instalment. A suggestion only: the database allocates. */
  duePaise: number;
  nextDueDate: string | null;
  isOverdue: boolean;
}

/**
 * Quick-collect search: active loans whose borrower name or mobile matches. Agents only see loans assigned to them
 * (RLS also limits what is visible). Read-only; the payment itself still goes through record_collection.
 */
type Ctx = NonNullable<Awaited<ReturnType<typeof ctx>>>;
const TARGET_COLS = "id, loan_number, borrower_name, borrower_mobile, outstanding_paise, next_due_date, is_overdue";

/** Active loans visible to the caller (agents: only loans assigned to them; RLS also applies). */
function targetQuery(c: Ctx) {
  let query = c.supabase.from("loan_overview").select(TARGET_COLS).eq("organization_id", c.org).eq("status", "active");
  if (c.role !== "admin") query = query.eq("assigned_agent_id", c.userId);
  return query;
}

/** Adds the "due now" suggestion: unpaid instalments due up to today, else the next instalment. */
async function toTargets(c: Ctx, data: unknown): Promise<CollectTarget[]> {
  const rows = (data ?? []) as {
    id: string;
    loan_number: string;
    borrower_name: string;
    borrower_mobile: string;
    outstanding_paise: number;
    next_due_date: string | null;
    is_overdue: boolean;
  }[];
  if (rows.length === 0) return [];
  const { data: inst } = await c.supabase
    .from("loan_installments")
    .select("loan_id, due_date, principal_due_paise, interest_due_paise, principal_paid_paise, interest_paid_paise")
    .in(
      "loan_id",
      rows.map((r) => r.id),
    )
    .order("seq");
  const today = todayIst();
  const due = new Map<string, { upToToday: number; next: number }>();
  for (const i of (inst ?? []) as { loan_id: string; due_date: string; principal_due_paise: number; interest_due_paise: number; principal_paid_paise: number; interest_paid_paise: number }[]) {
    const left = Number(i.principal_due_paise) + Number(i.interest_due_paise) - Number(i.principal_paid_paise) - Number(i.interest_paid_paise);
    if (left <= 0) continue;
    const d = due.get(i.loan_id) ?? { upToToday: 0, next: 0 };
    if (i.due_date <= today) d.upToToday += left;
    else if (d.next === 0) d.next = left;
    due.set(i.loan_id, d);
  }
  return rows.map((r) => {
    const d = due.get(r.id);
    return {
      loanId: r.id,
      loanNumber: r.loan_number,
      borrowerName: r.borrower_name,
      borrowerMobile: r.borrower_mobile,
      outstandingPaise: Number(r.outstanding_paise),
      duePaise: d ? d.upToToday || d.next : 0,
      nextDueDate: r.next_due_date,
      isOverdue: r.is_overdue,
    };
  });
}

/**
 * Quick-collect search: active loans whose borrower name or mobile matches. Read-only; the payment itself still goes
 * through record_collection.
 */
export async function searchCollectTargetsAction(raw: string): Promise<{ ok: boolean; items: CollectTarget[] }> {
  const c = await ctx();
  if (!c) return { ok: false, items: [] };
  const q = cleanSearch(raw);
  if (q.length < 2) return { ok: true, items: [] };
  const { data, error } = await targetQuery(c)
    .or(`borrower_name.ilike.%${q}%,borrower_mobile.ilike.%${q}%`)
    .order("borrower_name", { ascending: true })
    .limit(10);
  if (error) return { ok: false, items: [] };
  return { ok: true, items: await toTargets(c, data) };
}

/** One loan for quick collect (used when tapping "Collect" in the due list). Null if not active or not visible. */
export async function collectTargetById(loanId: string): Promise<CollectTarget | null> {
  const c = await ctx();
  if (!c || !UUID_RE.test(loanId)) return null;
  const { data, error } = await targetQuery(c).eq("id", loanId).limit(1);
  if (error) return null;
  return (await toTargets(c, data))[0] ?? null;
}

export async function recordCollectionAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const loan = str(fd, "loan");
  const amount = parseRupeesToPaise(str(fd, "amount"));
  const method = str(fd, "method");
  const key = str(fd, "idempotency_key");
  if (!UUID_RE.test(loan)) return failKey("loan_not_found");
  if (amount === null || amount <= 0) return failKey("invalid_amount");
  if (!(METHODS as readonly string[]).includes(method)) return failKey("invalid_value");
  if (key.length < 8 || key.length > 100) return failKey("invalid_value");

  // Backdating is an Admin-only feature; the database enforces this again.
  const when = str(fd, "collected_at"); // datetime-local, interpreted as India Standard Time
  let collectedAt: string | null = null;
  if (when) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when)) return failKey("invalid_value");
    collectedAt = `${when}:00+05:30`;
  }

  const { data, error } = await c.supabase.rpc("record_collection", {
    p_org: c.org,
    p_loan: loan,
    p_amount_paise: amount,
    p_method: method,
    p_idempotency_key: key,
    p_reference: strOrNull(fd, "reference"),
    p_notes: strOrNull(fd, "notes"),
    p_collected_at: collectedAt,
    p_backdate_reason: strOrNull(fd, "backdate_reason"),
  });
  if (error) return fail(error);
  refresh();
  const r = (data ?? {}) as { outstanding_paise?: number; loan_closed?: boolean; replayed?: boolean };
  let message = t("collect.ok", { outstanding: formatPaise(r.outstanding_paise ?? 0) });
  if (r.replayed) message = `${t("collect.replayed")} ${message}`;
  if (r.loan_closed) message = `${message} ${t("collect.loan_closed")}`;
  return { ok: true, message };
}

export async function reverseCollectionAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const id = str(fd, "collection");
  if (!UUID_RE.test(id)) return failKey("invalid_value");
  const { error } = await c.supabase.rpc("reverse_collection", { p_collection: id, p_reason: str(fd, "reason") });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("collections.reversed") };
}

export async function recordAttemptAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const borrower = str(fd, "borrower");
  const outcome = str(fd, "outcome");
  if (!UUID_RE.test(borrower) || !["not_home", "refused", "promised", "no_cash", "other"].includes(outcome)) return failKey("invalid_value");
  const loan = strOrNull(fd, "loan");
  const promised = strOrNull(fd, "promised_date");
  if ((loan && !UUID_RE.test(loan)) || (promised && !DATE_RE.test(promised))) return failKey("invalid_value");
  const { error } = await c.supabase.rpc("record_attempt", {
    p_org: c.org,
    p_borrower: borrower,
    p_outcome: outcome,
    p_loan: loan,
    p_promised_date: promised,
    p_note: strOrNull(fd, "note"),
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("common.saved") };
}

/* ---------------- penalties ---------------- */

export async function addPenaltyAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const loan = str(fd, "loan");
  const amount = parseRupeesToPaise(str(fd, "amount"));
  const effective = strOrNull(fd, "effective_date");
  if (!UUID_RE.test(loan)) return failKey("loan_not_found");
  if (amount === null || amount <= 0) return failKey("invalid_amount");
  if (effective && !DATE_RE.test(effective)) return failKey("invalid_value");
  const { error } = await c.supabase.rpc("add_penalty", {
    p_org: c.org,
    p_loan: loan,
    p_amount_paise: amount,
    p_reason: str(fd, "reason"),
    p_effective_date: effective,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("penalties.added") };
}

export async function adjustPenaltyAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const id = str(fd, "penalty");
  const action = str(fd, "action");
  if (!UUID_RE.test(id) || !["waive", "reverse"].includes(action)) return failKey("invalid_value");
  const { error } = await c.supabase.rpc("adjust_penalty", { p_penalty: id, p_action: action, p_reason: str(fd, "reason") });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("common.saved") };
}

/* ---------------- settlements ---------------- */

export async function submitSettlementAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const ids = fd.getAll("collection").map((v) => String(v)).filter((v) => UUID_RE.test(v));
  if (ids.length === 0) return failKey("invalid_collections");
  const amount = parseRupeesToPaise(str(fd, "amount"));
  const method = str(fd, "method");
  const key = str(fd, "idempotency_key");
  if (amount === null || amount <= 0) return failKey("invalid_amount");
  if (!(METHODS as readonly string[]).includes(method)) return failKey("invalid_value");
  if (key.length < 8 || key.length > 100) return failKey("invalid_value");
  const { error } = await c.supabase.rpc("submit_settlement", {
    p_org: c.org,
    p_collection_ids: ids,
    p_amount_paise: amount,
    p_method: method,
    p_idempotency_key: key,
    p_reference: strOrNull(fd, "reference"),
    p_remarks: strOrNull(fd, "remarks"),
    p_evidence_path: strOrNull(fd, "evidence_path"),
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("settlements.submitted") };
}

export async function reviewSettlementAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const id = str(fd, "settlement");
  const decision = str(fd, "decision");
  if (!UUID_RE.test(id) || !["under_review", "accepted", "partially_accepted", "rejected"].includes(decision)) return failKey("invalid_decision");
  let accepted: number | null = null;
  if (decision === "partially_accepted") {
    accepted = parseRupeesToPaise(str(fd, "accepted_amount"));
    if (accepted === null || accepted <= 0) return failKey("invalid_accepted_amount");
  }
  const { error } = await c.supabase.rpc("review_settlement", {
    p_settlement: id,
    p_decision: decision,
    p_accepted_amount_paise: accepted,
    p_reason: strOrNull(fd, "reason"),
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("common.saved") };
}

/* ---------------- deletes (same database rules as the phone app) ---------------- */

export async function deleteLoanAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const id = str(fd, "loan");
  if (!UUID_RE.test(id)) return failKey("invalid_value");
  const { error } = await c.supabase.rpc("delete_loan", { p_loan: id, p_reason: str(fd, "reason") });
  if (error) return fail(error);
  refresh();
  redirect("/app/loans");
}

export async function deleteBorrowerAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const id = str(fd, "borrower");
  if (!UUID_RE.test(id)) return failKey("invalid_value");
  const { error } = await c.supabase.rpc("delete_borrower", { p_borrower: id, p_reason: str(fd, "reason") });
  if (error) return fail(error);
  refresh();
  redirect("/app/borrowers");
}

export async function deleteSettlementAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const id = str(fd, "settlement");
  if (!UUID_RE.test(id)) return failKey("invalid_value");
  const { error } = await c.supabase.rpc("delete_settlement", { p_settlement: id, p_reason: str(fd, "reason") });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("del.done") };
}

export async function removeMemberAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const c = await ctx();
  if (!c) return failKey("forbidden");
  const { t } = await getT();
  const user = str(fd, "user");
  if (!UUID_RE.test(user)) return failKey("user_not_found");
  const { error } = await c.supabase.rpc("remove_member", { p_org: c.org, p_user: user, p_reason: str(fd, "reason") });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: t("del.done") };
}

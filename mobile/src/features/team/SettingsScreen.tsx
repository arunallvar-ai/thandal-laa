import { useEffect, useState } from "react";
import { useAgency, useSession } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useData } from "@/lib/useData";
import { supabase } from "@/lib/supabase";
import { errorCode } from "@/lib/format";
import { Button, Card, Chips, Field, Msg, Screen, Skeleton, T } from "@/components/ui";
import { Toggle } from "@/components/Action";
import { PhotoField } from "@/components/PhotoField";

const PARTS = ["penalty", "interest", "principal"] as const;

/** Admin: agency profile and financial rules (same RPCs and validation as the website). */
export default function Settings() {
  const { org, readOnly } = useAgency();
  const { reload: reloadSession } = useSession();
  const { t, tErr } = useI18n();
  const { data, loading } = useData(async () => {
    const [o, s] = await Promise.all([
      supabase.from("organizations").select("name, address, contact_phone, contact_email, default_language, logo_path").eq("id", org).maybeSingle(),
      supabase.from("organization_settings").select("*").eq("organization_id", org).maybeSingle(),
    ]);
    return { o: (o.data ?? {}) as Record<string, unknown>, s: (s.data ?? {}) as Record<string, unknown> };
  }, [org]);

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [lang, setLang] = useState<"en" | "ta">("en");
  const [logo, setLogo] = useState<string | null>(null);
  const [method, setMethod] = useState("");
  const [basis, setBasis] = useState("");
  const [order, setOrder] = useState<string[]>([]);
  const [advance, setAdvance] = useState("");
  const [grace, setGrace] = useState("0");
  const [prefix, setPrefix] = useState("");
  const [agentRegister, setAgentRegister] = useState(false);
  const [agentPenalty, setAgentPenalty] = useState(false);
  const [status, setStatus] = useState("pending");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"agency" | "rules" | null>(null);
  const [msg, setMsg] = useState<{ where: "agency" | "rules"; text: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!data) return;
    const { o, s } = data;
    setName(String(o.name ?? ""));
    setAddress(String(o.address ?? ""));
    setPhone(String(o.contact_phone ?? ""));
    setEmail(String(o.contact_email ?? ""));
    setLang(o.default_language === "ta" ? "ta" : "en");
    setMethod(String(s.interest_method ?? ""));
    setBasis(String(s.rate_basis ?? ""));
    setOrder(Array.isArray(s.allocation_order) ? (s.allocation_order as string[]) : []);
    setAdvance(String(s.advance_policy ?? ""));
    setGrace(String(s.overdue_grace_days ?? 0));
    setPrefix(String(s.loan_number_prefix ?? ""));
    setAgentRegister(Boolean(s.agent_can_register_borrowers));
    setAgentPenalty(Boolean(s.agent_can_add_penalties));
    setStatus(String(s.financial_rules_status ?? "pending"));
  }, [data]);

  if (loading) return <Skeleton rows={6} />;

  const fail = (where: "agency" | "rules", e: { message: string; code?: string } | string) =>
    setMsg({ where, ok: false, text: typeof e === "string" ? tErr(e) : /fetch|network/i.test(e.message) ? t("m.no_internet") : tErr(errorCode(e)) });

  async function saveAgency() {
    setMsg(null);
    if (name.trim().length < 2) return fail("agency", "name_required");
    setBusy("agency");
    const { error } = await supabase.rpc("update_organization", {
      p_org: org,
      p_name: name.trim(),
      p_address: address.trim() || null,
      p_phone: phone.trim() || null,
      p_email: email.trim() || null,
      p_language: lang,
      p_logo_path: logo,
    });
    if (error) {
      setBusy(null);
      return fail("agency", error);
    }
    const px = prefix.trim().toUpperCase();
    if (px && !/^[A-Z0-9]{1,6}$/.test(px)) {
      setBusy(null);
      return fail("agency", "invalid_value");
    }
    const r2 = await supabase.rpc("update_org_settings", { p_org: org, p_settings: { loan_number_prefix: px }, p_reason: null });
    setBusy(null);
    if (r2.error) return fail("agency", r2.error);
    setMsg({ where: "agency", ok: true, text: t("common.saved") });
    reloadSession();
  }

  async function saveRules() {
    setMsg(null);
    const settings: Record<string, unknown> = {};
    if (method) settings.interest_method = method;
    if (basis) settings.rate_basis = basis;
    if (advance) settings.advance_policy = advance;
    if (order.length) {
      if (order.length !== 3 || new Set(order).size !== 3) return fail("rules", "allocation_invalid");
      settings.allocation_order = order;
    }
    const g = Number(grace || "0");
    if (!Number.isInteger(g) || g < 0 || g > 365) return fail("rules", "invalid_value");
    settings.overdue_grace_days = g;
    settings.agent_can_register_borrowers = agentRegister;
    settings.agent_can_add_penalties = agentPenalty;
    settings.financial_rules_status = status;
    setBusy("rules");
    const { error } = await supabase.rpc("update_org_settings", { p_org: org, p_settings: settings, p_reason: reason.trim() || null });
    setBusy(null);
    if (error) return fail("rules", error);
    setMsg({ where: "rules", ok: true, text: t("common.saved") });
  }

  const opt = (prefix: string, vals: string[]) => vals.map((v) => [v, t(`${prefix}.${v}` as Key)] as [string, string]);

  return (
    <Screen keyboard>
      <Card style={{ gap: 14 }}>
        <T variant="h2">{t("settings.agency")}</T>
        <Field label={t("settings.agency_name")} value={name} onChangeText={setName} />
        <Field label={t("settings.address")} value={address} onChangeText={setAddress} />
        <Field label={t("settings.phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        <Field label={t("auth.email")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
        <Chips
          label={t("settings.language")}
          value={lang}
          onChange={setLang}
          options={[
            ["en", "English"],
            ["ta", "தமிழ்"],
          ]}
        />
        <Field label={t("settings.loan_prefix")} value={prefix} onChangeText={(v) => setPrefix(v.toUpperCase())} autoCapitalize="characters" maxLength={6} placeholder="SM" />
        <PhotoField label={t("settings.logo")} bucket="agency-logos" folder={org} onPath={setLogo} />
        {msg?.where === "agency" ? <Msg text={msg.text} tone={msg.ok ? "ok" : "danger"} /> : null}
        {!readOnly ? <Button title={t("common.save")} onPress={saveAgency} busy={busy === "agency"} /> : null}
      </Card>

      <Card style={{ gap: 14 }}>
        <T variant="h2">{t("settings.rules")}</T>
        {status === "approved" ? <Msg text={t("settings.rules_approved")} tone="ok" /> : <Msg text={t("dash.rules_pending")} tone="warn" />}
        <T variant="small" tone="muted">
          {t("settings.rules_hint")}
        </T>
        <Chips label={t("settings.interest_method")} value={method} onChange={setMethod} options={opt("method", ["flat", "monthly_flat", "reducing_balance", "fixed_total"])} />
        <Chips label={t("settings.rate_basis")} value={basis} onChange={setBasis} options={opt("basis", ["per_term", "per_month", "per_year"])} />
        <T variant="label">{t("settings.allocation")}</T>
        <T tone="muted">{order.length ? order.map((o, i) => `${i + 1}. ${t(`alloc.${o}` as Key)}`).join("   ") : t("settings.not_set")}</T>
        <Chips
          value={""}
          onChange={(p: string) => setOrder(order.includes(p) ? order.filter((x) => x !== p) : [...order, p].slice(0, 3))}
          options={PARTS.map((p) => [p, `${order.includes(p) ? `${order.indexOf(p) + 1}. ` : ""}${t(`alloc.${p}` as Key)}`] as [string, string])}
        />
        <Chips label={t("settings.advance")} value={advance} onChange={setAdvance} options={opt("advance", ["credit_balance", "reject"])} />
        <Field label={t("settings.grace_days")} value={grace} onChangeText={setGrace} keyboardType="number-pad" maxLength={3} />
        <Toggle label={t("settings.agent_register")} value={agentRegister} onChange={setAgentRegister} />
        <Toggle label={t("settings.agent_penalty")} value={agentPenalty} onChange={setAgentPenalty} />
        <Chips
          label={t("settings.rules_status")}
          value={status}
          onChange={setStatus}
          options={[
            ["pending", t("settings.status_pending")],
            ["approved", t("settings.status_approved")],
          ]}
        />
        <Field label={t("settings.change_reason")} value={reason} onChangeText={setReason} maxLength={300} />
        {msg?.where === "rules" ? <Msg text={msg.text} tone={msg.ok ? "ok" : "danger"} /> : null}
        {!readOnly ? <Button title={t("common.save")} onPress={saveRules} busy={busy === "rules"} /> : null}
      </Card>
    </Screen>
  );
}

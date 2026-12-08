import { useState } from "react";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { errorCode } from "@/lib/format";
import { Button, Card, Field, Msg, Screen, T } from "@/components/ui";

function normalized(phone: string): string | null {
  const d = phone.replace(/\D/g, "");
  const ten = d.length === 12 && d.startsWith("91") ? d.slice(2) : d.length === 11 && d.startsWith("0") ? d.slice(1) : d;
  return /^[6-9]\d{9}$/.test(ten) ? `+91${ten}` : null;
}

/** Borrower: verify the mobile number by SMS code, then claim the borrower identity registered with that number. */
export default function Verify() {
  const { t, tErr } = useI18n();
  const { reload } = useSession();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function send() {
    const p = normalized(phone);
    if (!p) return setMsg({ text: t("err.invalid_mobile"), ok: false });
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ phone: p });
    setBusy(false);
    if (error) return setMsg({ text: /provider|sms|unsupported/i.test(error.message) ? t("me.sms_not_configured") : t("me.verify_failed"), ok: false });
    setStep("code");
    setMsg({ text: t("me.code_sent"), ok: true });
  }

  async function verify() {
    const p = normalized(phone);
    if (!p) return;
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ phone: p, token: code.trim(), type: "phone_change" });
    if (error) {
      setBusy(false);
      return setMsg({ text: t("me.verify_failed"), ok: false });
    }
    const res = await supabase.rpc("claim_borrower_identity");
    setBusy(false);
    if (res.error) return setMsg({ text: tErr(errorCode(res.error)), ok: false });
    await reload();
    router.replace("/");
  }

  return (
    <Screen keyboard>
      <Card style={{ gap: 12 }}>
        <T variant="h2">{t("me.verify_title")}</T>
        <T tone="muted">{t("me.verify_hint")}</T>
        <Field label={t("borrowers.mobile")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="98765 43210" editable={step === "phone"} autoComplete="tel" />
        {step === "code" ? <Field label={t("me.code")} value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={8} /> : null}
        {msg ? <Msg text={msg.text} tone={msg.ok ? "ok" : "danger"} /> : null}
        {step === "phone" ? <Button title={t("me.send_code")} onPress={send} busy={busy} big /> : <Button title={t("me.verify_btn")} onPress={verify} busy={busy} big />}
      </Card>
    </Screen>
  );
}

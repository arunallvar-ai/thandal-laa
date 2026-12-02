"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { ActionState } from "@/lib/action";

interface Props {
  claim: () => Promise<ActionState>;
  labels: { mobile: string; sendCode: string; code: string; verify: string; sent: string; failed: string; notConfigured: string };
}

/**
 * Borrower mobile verification. Identity is only created for a mobile the auth provider has confirmed by OTP.
 * Requires an SMS provider to be configured in Supabase Auth (see docs/DEPLOYMENT.md).
 */
export function PhoneVerify({ claim, labels }: Props) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function normalized(): string | null {
    const digits = phone.replace(/\D/g, "");
    const ten = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
    return /^[6-9]\d{9}$/.test(ten) ? `+91${ten}` : null;
  }

  async function sendCode() {
    const p = normalized();
    if (!p) {
      setMsg({ tone: "error", text: labels.failed });
      return;
    }
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ phone: p });
    if (error) {
      setMsg({ tone: "error", text: /provider|sms|unsupported/i.test(error.message) ? labels.notConfigured : labels.failed });
      return;
    }
    setStep("code");
    setMsg({ tone: "ok", text: labels.sent });
  }

  async function verify() {
    const p = normalized();
    if (!p) return;
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({ phone: p, token: code.trim(), type: "phone_change" });
    if (error) {
      setMsg({ tone: "error", text: labels.failed });
      return;
    }
    const res = await claim();
    if (!res.ok) {
      setMsg({ tone: "error", text: res.error ?? labels.failed });
      return;
    }
    router.push("/me");
    router.refresh();
  }

  return (
    <div className="form">
      <label>
        {labels.mobile}
        <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="numeric" disabled={step === "code"} placeholder="98765 43210" />
      </label>
      {step === "phone" ? (
        <button type="button" className="btn" disabled={pending} onClick={() => startTransition(sendCode)}>
          {labels.sendCode}
        </button>
      ) : (
        <>
          <label>
            {labels.code}
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={8} />
          </label>
          <button type="button" className="btn" disabled={pending || code.trim().length < 4} onClick={() => startTransition(verify)}>
            {labels.verify}
          </button>
        </>
      )}
      {msg ? (
        <p role={msg.tone === "error" ? "alert" : "status"} className={`msg ${msg.tone}`}>
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}

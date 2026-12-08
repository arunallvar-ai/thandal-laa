import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { Button, Card, Field, Msg, Screen, T } from "@/components/ui";

const SITE = "https://thandal-laa.vercel.app";

export default function Forgot() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return;
    setBusy(true);
    // The reset link opens the website, where the new password is set; then log in here.
    await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: `${SITE}/auth/callback?next=/reset-password` });
    setBusy(false);
    setSent(true);
  }

  return (
    <Screen keyboard>
      <Card style={{ gap: 14 }}>
        <Field label={t("auth.email")} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        {sent ? <Msg text={t("auth.reset_sent")} tone="ok" /> : null}
        <Button title={t("auth.send_reset")} onPress={submit} busy={busy} big />
        <T variant="small" tone="muted">
          {t("m.reset_hint")}
        </T>
      </Card>
    </Screen>
  );
}

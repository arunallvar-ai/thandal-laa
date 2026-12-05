import { useState } from "react";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { Button, Card, Field, Msg, Screen } from "@/components/ui";

export default function Signup() {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  async function submit() {
    setMsg(null);
    if (name.trim().length < 2) return setMsg({ text: t("err.name_required"), ok: false });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setMsg({ text: t("err.invalid_email"), ok: false });
    if (password.length < 8) return setMsg({ text: t("err.weak_password"), ok: false });
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { data: { full_name: name.trim() }, emailRedirectTo: "https://thandal-laa.vercel.app/auth/callback" },
    });
    setBusy(false);
    if (error) return setMsg({ text: /registered|exists/i.test(error.message) ? t("err.email_taken") : t("err.unknown"), ok: false });
    if (data.session) router.replace("/");
    else setMsg({ text: t("auth.check_email"), ok: true });
  }

  return (
    <Screen keyboard>
      <Card style={{ gap: 14 }}>
        <Field label={t("auth.full_name")} value={name} onChangeText={setName} autoComplete="name" textContentType="name" />
        <Field label={t("auth.email")} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Field label={t("auth.password")} hint={t("auth.password_hint")} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
        {msg ? <Msg text={msg.text} tone={msg.ok ? "ok" : "danger"} /> : null}
        <Button title={t("auth.signup")} onPress={submit} busy={busy} big />
        {msg?.ok ? <Button title={t("auth.login")} variant="secondary" onPress={() => router.replace("/login")} /> : null}
      </Card>
    </Screen>
  );
}

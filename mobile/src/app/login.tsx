import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { Link, router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { Button, Card, Field, Msg, Screen, Segmented, T } from "@/components/ui";
import { BrandMark } from "@/components/BrandMark";
import { TEST_LOGINS, TEST_MODE } from "@/lib/testMode";

export default function Login() {
  const { t, lang, setLang } = useI18n();
  const { c } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(!TEST_MODE);
  const [quick, setQuick] = useState<string | null>(null);

  async function quickLogin(role: "agent" | "admin") {
    const acc = TEST_LOGINS.find((a) => a.role === role);
    if (!acc) return;
    setErr(null);
    setQuick(role);
    const { error } = await supabase.auth.signInWithPassword({ email: acc.email, password: acc.password });
    setQuick(null);
    if (error) return setErr(/fetch|network/i.test(error.message) ? t("m.no_internet") : t("err.invalid_login"));
    router.replace("/");
  }

  async function submit() {
    setErr(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !password) {
      setErr(t("err.invalid_login"));
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (error) {
      setErr(/fetch|network/i.test(error.message) ? t("m.no_internet") : t("err.invalid_login"));
      return;
    }
    router.replace("/");
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Screen keyboard>
          <View style={{ alignItems: "flex-end" }}>
            <View style={{ width: 200 }}>
              <Segmented value={lang} options={[["en", "English"], ["ta", "தமிழ்"]]} onChange={setLang} />
            </View>
          </View>
          <View style={{ alignItems: "center", gap: 10, marginTop: 24, marginBottom: 8 }}>
            <BrandMark size={72} />
            <T variant="title">{t("app.name")}</T>
            <T tone="muted">{t("app.tagline")}</T>
          </View>
          {TEST_MODE ? (
            <Card style={{ gap: 12 }}>
              <T variant="h2">{t("m.test_title")}</T>
              <T tone="muted">{t("m.test_hint")}</T>
              <Button title={t("m.open_as_agent")} icon="walk" big busy={quick === "agent"} disabled={quick !== null} onPress={() => quickLogin("agent")} />
              <Button title={t("m.open_as_admin")} icon="briefcase" big variant="secondary" busy={quick === "admin"} disabled={quick !== null} onPress={() => quickLogin("admin")} />
              {err && !showForm ? <Msg text={err} /> : null}
              {!showForm ? <Button title={t("m.email_login")} variant="ghost" onPress={() => setShowForm(true)} /> : null}
            </Card>
          ) : null}
          {showForm ? (
          <Card style={{ gap: 14 }}>
            <Field label={t("auth.email")} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="next" />
            <Field label={t("auth.password")} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
            {err ? <Msg text={err} /> : null}
            <Button title={t("auth.login")} onPress={submit} busy={busy} big />
            <Link href="/forgot" style={{ color: c.link, fontSize: 15, textAlign: "center", paddingVertical: 6 }}>
              {t("auth.forgot")}
            </Link>
          </Card>
          ) : null}
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 6 }}>
            <T tone="muted">{t("auth.no_account")}</T>
            <Link href="/signup" style={{ color: c.link, fontSize: 16, fontWeight: "700" }}>
              {t("auth.signup")}
            </Link>
          </View>
        </Screen>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

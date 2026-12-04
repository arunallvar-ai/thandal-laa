import { useState } from "react";
import { router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { errorCode } from "@/lib/format";
import { Button, Card, Field, Msg, Screen, Segmented, T } from "@/components/ui";

/** First login without an agency or borrower identity: create an agency, wait to be added as agent, or verify as borrower. */
export default function Onboarding() {
  const { t, tErr, lang } = useI18n();
  const { profile, reload, signOut, switchOrg } = useSession();
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<"en" | "ta">(lang);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function create() {
    setErr(null);
    if (name.trim().length < 2) return setErr(t("err.name_required"));
    setBusy(true);
    const { data, error } = await supabase.rpc("create_organization", { p_name: name.trim(), p_language: language });
    setBusy(false);
    if (error) return setErr(tErr(errorCode(error)));
    await switchOrg(String(data));
    await reload();
    router.replace("/");
  }

  return (
    <Screen keyboard>
      <Card style={{ gap: 12 }}>
        <T variant="h2">{t("onboarding.create_agency")}</T>
        <T tone="muted">{t("onboarding.create_hint")}</T>
        <Field label={t("settings.agency_name")} value={name} onChangeText={setName} />
        <T variant="label">{t("settings.language")}</T>
        <Segmented value={language} options={[["en", "English"], ["ta", "தமிழ்"]]} onChange={setLanguage} />
        {err ? <Msg text={err} /> : null}
        <Button title={t("onboarding.create_btn")} onPress={create} busy={busy} />
      </Card>
      <Card style={{ gap: 10 }}>
        <T variant="h2">{t("onboarding.agent_title")}</T>
        <T tone="muted">{t("onboarding.agent_hint")}</T>
        <T style={{ fontWeight: "700" }}>{profile?.email}</T>
        <Button
          title={t("m.check_again")}
          variant="secondary"
          icon="refresh"
          busy={checking}
          onPress={async () => {
            setChecking(true);
            await reload();
            setChecking(false);
            router.replace("/");
          }}
        />
      </Card>
      <Card style={{ gap: 10 }}>
        <T variant="h2">{t("onboarding.borrower_title")}</T>
        <T tone="muted">{t("onboarding.borrower_hint")}</T>
        <Button title={t("onboarding.borrower_btn")} variant="secondary" icon="phone-portrait-outline" onPress={() => router.push("/verify")} />
      </Card>
      <Button title={t("auth.logout")} variant="ghost" onPress={signOut} />
    </Screen>
  );
}

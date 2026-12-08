import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSession } from "@/lib/session";
import { useI18n, type Key } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { Button, Card, List, Row, Screen, Segmented, T } from "@/components/ui";

/** Language, theme, agency switch, borrower/agency area switch, logout. */
export default function Account() {
  const { profile, active, switchOrg, signOut } = useSession();
  const { t, lang, setLang } = useI18n();
  const { pref, setPref, c } = useTheme();

  return (
    <Screen>
      <Card style={{ gap: 4 }}>
        <T variant="h2">{profile?.fullName || profile?.email}</T>
        {profile?.fullName ? <T tone="muted">{profile.email}</T> : null}
        {active ? (
          <T tone="muted">
            {active.org.name} · {t(`role.${active.role}` as Key)}
          </T>
        ) : null}
      </Card>

      <Card style={{ gap: 10 }}>
        <T variant="label">{t("nav.language")}</T>
        <Segmented value={lang} options={[["en", "English"], ["ta", "தமிழ்"]]} onChange={setLang} />
        <T variant="label" style={{ marginTop: 6 }}>
          {t("theme.title")}
        </T>
        <Segmented
          value={pref}
          onChange={setPref}
          options={[
            ["light", t("theme.light")],
            ["dark", t("theme.dark")],
            ["system", t("theme.system")],
          ]}
        />
      </Card>

      {(profile?.memberships.length ?? 0) > 1 ? (
        <>
          <T variant="label">{t("nav.switch_agency")}</T>
          <List>
            {profile!.memberships.map((m, i) => (
              <Row
                key={m.organization_id}
                first={i === 0}
                title={m.org.name}
                subtitle={t(`role.${m.role}` as Key)}
                right={m.organization_id === active?.organization_id ? <Ionicons name="checkmark-circle" size={22} color={c.brand} /> : undefined}
                onPress={async () => {
                  await switchOrg(m.organization_id);
                  router.replace("/agency");
                }}
              />
            ))}
          </List>
        </>
      ) : null}

      <List>
        {profile?.hasBorrowerIdentity ? <Row first icon="wallet-outline" title={t("nav.my_loans")} onPress={() => router.replace("/me")} /> : null}
        {active ? <Row first={!profile?.hasBorrowerIdentity} icon="business-outline" title={t("nav.agency_area")} onPress={() => router.replace("/agency")} /> : null}
      </List>

      <Button
        title={t("auth.logout")}
        variant="secondary"
        icon="log-out-outline"
        onPress={async () => {
          await signOut();
          router.replace("/login");
        }}
      />
    </Screen>
  );
}

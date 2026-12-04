import { useCallback } from "react";
import { Redirect, Stack } from "expo-router";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { useAutoFlush } from "@/features/collect/offline";

export default function AgencyLayout() {
  const { active, auth } = useSession();
  const { c } = useTheme();
  const { t } = useI18n();
  useAutoFlush(useCallback(() => undefined, []));
  if (!auth || !active) return <Redirect href="/" />;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.card },
        headerTintColor: c.text,
        headerTitleStyle: { fontWeight: "700" },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: c.bg },
        headerBackButtonDisplayMode: "minimal",
        animation: "slide_from_right",
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="collect/[id]" options={{ title: t("quick.title"), presentation: "card" }} />
      <Stack.Screen name="loan/[id]" options={{ title: t("nav.loans") }} />
      <Stack.Screen name="loan/new" options={{ title: t("loans.new") }} />
      <Stack.Screen name="borrower/[id]" options={{ title: t("loans.borrower") }} />
      <Stack.Screen name="borrower/new" options={{ title: t("borrowers.register") }} />
      <Stack.Screen name="collections" options={{ title: t("nav.collections") }} />
      <Stack.Screen name="penalties" options={{ title: t("nav.penalties") }} />
      <Stack.Screen name="settlements" options={{ title: t("nav.settlements") }} />
      <Stack.Screen name="agents" options={{ title: t("nav.agents") }} />
      <Stack.Screen name="settings" options={{ title: t("nav.settings") }} />
      <Stack.Screen name="pending" options={{ title: t("m.pending_title") }} />
    </Stack>
  );
}

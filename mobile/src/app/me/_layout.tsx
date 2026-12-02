import { Redirect, Stack } from "expo-router";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";

export default function BorrowerLayout() {
  const { auth } = useSession();
  const { c } = useTheme();
  const { t } = useI18n();
  if (!auth) return <Redirect href="/" />;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.card },
        headerTintColor: c.text,
        headerTitleStyle: { fontWeight: "700" },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: c.bg },
        headerBackButtonDisplayMode: "minimal",
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="my-loan/[id]" options={{ title: t("nav.loans") }} />
    </Stack>
  );
}

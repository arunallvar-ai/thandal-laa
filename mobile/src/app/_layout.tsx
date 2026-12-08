import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider as NavThemeProvider, DarkTheme, DefaultTheme } from "expo-router";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { I18nProvider, useI18n } from "@/lib/i18n";
import { SessionProvider } from "@/lib/session";

function Nav() {
  const { c, dark } = useTheme();
  const { t } = useI18n();
  const base = dark ? DarkTheme : DefaultTheme;
  return (
    <NavThemeProvider value={{ ...base, colors: { ...base.colors, primary: c.brand, background: c.bg, card: c.card, text: c.text, border: c.line } }}>
      <StatusBar style={dark ? "light" : "dark"} />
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
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="signup" options={{ title: t("auth.signup") }} />
        <Stack.Screen name="forgot" options={{ title: t("auth.forgot") }} />
        <Stack.Screen name="onboarding" options={{ title: t("onboarding.title"), headerBackVisible: false }} />
        <Stack.Screen name="verify" options={{ title: t("me.verify_btn") }} />
        <Stack.Screen name="account" options={{ title: t("m.account") }} />
        <Stack.Screen name="agency" options={{ headerShown: false }} />
        <Stack.Screen name="me" options={{ headerShown: false }} />
      </Stack>
    </NavThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <I18nProvider>
          <SessionProvider>
            <Nav />
          </SessionProvider>
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

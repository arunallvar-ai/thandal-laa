import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { HeaderRight } from "@/components/AgencyHeader";

export default function BorrowerTabs() {
  const { c } = useTheme();
  const { t } = useI18n();
  const icon = (on: keyof typeof Ionicons.glyphMap, off: keyof typeof Ionicons.glyphMap) =>
    function TabIcon({ color, focused }: { color: string; focused: boolean }) {
      return <Ionicons name={focused ? on : off} size={24} color={color} />;
    };
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.card },
        headerTintColor: c.text,
        headerShadowVisible: false,
        headerRight: () => <HeaderRight />,
        tabBarActiveTintColor: c.brand,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("nav.home"), headerTitle: t("me.title"), tabBarIcon: icon("home", "home-outline") as never }} />
      <Tabs.Screen name="loans" options={{ title: t("nav.loans"), tabBarIcon: icon("document-text", "document-text-outline") as never }} />
      <Tabs.Screen name="agencies" options={{ title: t("me.agencies"), tabBarIcon: icon("business", "business-outline") as never }} />
      <Tabs.Screen name="notifications" options={{ title: t("me.notifications"), tabBarIcon: icon("notifications", "notifications-outline") as never }} />
    </Tabs>
  );
}

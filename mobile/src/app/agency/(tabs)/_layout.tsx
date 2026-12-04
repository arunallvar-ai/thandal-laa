import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { useAgency } from "@/lib/session";
import { usePending } from "@/features/collect/offline";
import { HeaderTitle, HeaderRight } from "@/components/AgencyHeader";

export default function AgencyTabs() {
  const { c } = useTheme();
  const { t } = useI18n();
  const { isAdmin } = useAgency();
  const pending = usePending().length;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.card },
        headerTintColor: c.text,
        headerShadowVisible: false,
        headerTitle: () => <HeaderTitle />,
        headerRight: () => <HeaderRight />,
        tabBarActiveTintColor: c.brand,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("nav.collect"),
          tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "cash" : "cash-outline"} size={24} color={color as string} />,
          tabBarBadge: pending > 0 ? pending : undefined,
        }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{
          title: t("nav.dashboard"),
          tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "stats-chart" : "stats-chart-outline"} size={24} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="loans"
        options={{
          title: t("nav.loans"),
          // Agents collect from the Collect tab; their full loan list is under More.
          href: isAdmin ? undefined : null,
          tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "document-text" : "document-text-outline"} size={24} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="borrowers"
        options={{
          title: t("nav.borrowers"),
          tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "people" : "people-outline"} size={24} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t("nav.more"),
          tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? "grid" : "grid-outline"} size={24} color={color as string} />,
        }}
      />
    </Tabs>
  );
}

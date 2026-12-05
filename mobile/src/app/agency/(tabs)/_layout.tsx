import { Tabs } from "expo-router";
import { useTheme } from "@/lib/theme";
import { useI18n, type Key } from "@/lib/i18n";
import { useAgency } from "@/lib/session";
import { usePending } from "@/features/collect/offline";
import { HeaderTitle, HeaderRight } from "@/components/AgencyHeader";
import { BackButton, hiddenTab, TabIcon, useTabBarOptions } from "@/components/TabBar";

/** Hidden screens: reachable by navigation, not shown as tabs, with a back button. The tab bar stays visible. */
const HIDDEN: [string, Key][] = [
  ["collect/[id]", "quick.title"],
  ["loan/[id]", "nav.loans"],
  ["loan/new", "loans.new"],
  ["borrower/[id]", "loans.borrower"],
  ["borrower/new", "borrowers.register"],
  ["collections", "nav.collections"],
  ["penalties", "nav.penalties"],
  ["settlements", "nav.settlements"],
  ["agents", "nav.agents"],
  ["settings", "nav.settings"],
  ["pending", "m.pending_title"],
  ["account", "m.account"],
];

export default function AgencyTabs() {
  const { c, dark } = useTheme();
  const { t } = useI18n();
  const { isAdmin } = useAgency();
  const pending = usePending().length;
  const base = useTabBarOptions(c, dark);
  return (
    <Tabs backBehavior="history" screenOptions={{ ...base, headerTitle: () => <HeaderTitle />, headerRight: () => <HeaderRight /> }}>
      <Tabs.Screen
        name="index"
        options={{
          title: t("nav.collect"),
          tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "cash" : "cash-outline"} focused={focused} color={color as string} c={c} />,
          tabBarBadge: pending > 0 ? pending : undefined,
        }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{
          title: t("nav.dashboard"),
          tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "stats-chart" : "stats-chart-outline"} focused={focused} color={color as string} c={c} />,
        }}
      />
      <Tabs.Screen
        name="loans"
        options={{
          title: t("nav.loans"),
          // Agents collect from the Collect tab; their full loan list is under More.
          ...(isAdmin ? {} : hiddenTab),
          tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "document-text" : "document-text-outline"} focused={focused} color={color as string} c={c} />,
        }}
      />
      <Tabs.Screen
        name="borrowers"
        options={{
          title: t("nav.borrowers"),
          tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "people" : "people-outline"} focused={focused} color={color as string} c={c} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t("nav.more"),
          tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "grid" : "grid-outline"} focused={focused} color={color as string} c={c} />,
        }}
      />
      {HIDDEN.map(([name, key]) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            ...hiddenTab,
            title: t(key),
            headerTitle: t(key),
            headerTitleStyle: { fontWeight: "700", color: c.text },
            headerRight: () => null,
            headerLeft: () => <BackButton color={c.text} fallback="/agency" />,
          }}
        />
      ))}
    </Tabs>
  );
}

import { Tabs } from "expo-router";
import { useTheme } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { HeaderRight } from "@/components/AgencyHeader";
import { BackButton, hiddenTab, TabIcon, useTabBarOptions } from "@/components/TabBar";

export default function BorrowerTabs() {
  const { c, dark } = useTheme();
  const { t } = useI18n();
  const base = useTabBarOptions(c, dark);
  const hidden = (title: string) => ({
    ...hiddenTab,
    title,
    headerRight: () => null,
    headerLeft: () => <BackButton color={c.text} fallback="/me" />,
  });
  return (
    <Tabs backBehavior="history" screenOptions={{ ...base, headerTitleStyle: { fontWeight: "700" }, headerRight: () => <HeaderRight /> }}>
      <Tabs.Screen
        name="index"
        options={{ title: t("nav.home"), headerTitle: t("me.title"), tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "home" : "home-outline"} focused={focused} color={color as string} c={c} /> }}
      />
      <Tabs.Screen
        name="loans"
        options={{ title: t("nav.loans"), tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "document-text" : "document-text-outline"} focused={focused} color={color as string} c={c} /> }}
      />
      <Tabs.Screen
        name="agencies"
        options={{ title: t("me.agencies"), tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "business" : "business-outline"} focused={focused} color={color as string} c={c} /> }}
      />
      <Tabs.Screen
        name="notifications"
        options={{ title: t("me.notifications"), tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "notifications" : "notifications-outline"} focused={focused} color={color as string} c={c} /> }}
      />
      <Tabs.Screen name="my-loan/[id]" options={hidden(t("nav.loans"))} />
      <Tabs.Screen name="account" options={hidden(t("m.account"))} />
    </Tabs>
  );
}

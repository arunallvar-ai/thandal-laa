import { useCallback, useState, type ComponentType } from "react";
import { Pressable, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Colors } from "@/lib/theme";

/** Floating, rounded bottom tab bar that stays on every screen. */
export function useTabBarOptions(c: Colors, dark: boolean) {
  const insets = useSafeAreaInsets();
  return {
    tabBarActiveTintColor: c.brand,
    tabBarInactiveTintColor: c.muted,
    tabBarStyle: {
      position: "absolute" as const,
      left: 12,
      right: 12,
      bottom: Math.max(insets.bottom, 10),
      height: 66,
      paddingTop: 8,
      paddingBottom: 8,
      borderRadius: 24,
      borderTopWidth: 0,
      backgroundColor: c.card,
      shadowColor: c.shadow,
      shadowOpacity: dark ? 0 : 0.12,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
      borderWidth: dark ? 1 : 0,
      borderColor: c.line,
    },
    tabBarItemStyle: { borderRadius: 18 },
    tabBarLabelStyle: { fontSize: 11, fontWeight: "700" as const },
    sceneStyle: { backgroundColor: c.bg },
    headerStyle: { backgroundColor: c.bg },
    headerTintColor: c.text,
    headerShadowVisible: false,
  };
}

/** Tab icon with a soft pill behind the active one. */
export function TabIcon({ name, focused, color, c }: { name: keyof typeof Ionicons.glyphMap; focused: boolean; color: string; c: Colors }) {
  return (
    <View style={{ width: 46, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: focused ? c.brandSoft : "transparent" }}>
      <Ionicons name={name} size={22} color={color} />
    </View>
  );
}

/**
 * Options for a screen that must stay reachable but not appear in the tab bar. (In this Expo Router version
 * `href: null` makes a route unreachable — it redirects — so the button is hidden instead.)
 */
export const hiddenTab = { tabBarButton: () => null, tabBarItemStyle: { display: "none" as const } };

export function BackButton({ color, fallback }: { color: string; fallback: "/agency" | "/me" }) {
  return (
    <Pressable
      accessibilityLabel="Back"
      hitSlop={12}
      onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
      style={{ paddingHorizontal: 14, paddingVertical: 6 }}
    >
      <Ionicons name="arrow-back" size={24} color={color} />
    </Pressable>
  );
}

/**
 * Detail screens live inside the tab navigator (so the tab bar stays visible). Tabs keep screens mounted, so this
 * wrapper gives the screen a fresh start each time it is opened or its parameters change — same as a normal page.
 */
export function freshOnFocus(Screen: ComponentType) {
  return function Fresh() {
    const params = useLocalSearchParams();
    const [n, setN] = useState(0);
    useFocusEffect(
      useCallback(() => {
        setN((x) => x + 1);
      }, []),
    );
    return <Screen key={`${n}:${JSON.stringify(params)}`} />;
  };
}

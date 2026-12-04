import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";
import { BrandMark } from "@/components/BrandMark";
import { T } from "@/components/ui";

export function HeaderTitle() {
  const { active } = useSession();
  const name = active?.org.name ?? "";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, maxWidth: 260 }}>
      <BrandMark size={32} letter={name.trim().charAt(0).toUpperCase() || undefined} />
      <T variant="h2" numberOfLines={1}>
        {name}
      </T>
    </View>
  );
}

export function HeaderRight() {
  const { c } = useTheme();
  return (
    <Pressable onPress={() => router.push("/account")} hitSlop={12} style={{ paddingHorizontal: 16 }} accessibilityLabel="Account">
      <Ionicons name="person-circle-outline" size={30} color={c.text} />
    </Pressable>
  );
}

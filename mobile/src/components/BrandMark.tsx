import { Text, View } from "react-native";
import { useTheme } from "@/lib/theme";

/** App mark: ₹ on the brand colour (same as the app icon). */
export function BrandMark({ size = 40, letter }: { size?: number; letter?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.26, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: c.onBrand, fontSize: size * 0.5, fontWeight: "800" }}>{letter ?? "₹"}</Text>
    </View>
  );
}

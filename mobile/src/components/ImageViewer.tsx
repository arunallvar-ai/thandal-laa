import { useState } from "react";
import { Image, Modal, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { T, tap } from "./ui";

/** Small tappable image; tap opens the full-size image on a dark screen. Display only. */
export function Thumb({ uri, label, size = 96, onPress, caption = true }: { uri: string | null; label?: string; size?: number; onPress?: () => void; caption?: boolean }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  return (
    <View style={{ gap: 6, alignItems: "center" }}>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={label ? `${label} · ${t("img.view_full")}` : t("img.view_full")}
        disabled={!uri}
        onPress={() => {
          tap();
          if (onPress) onPress();
          else setOpen(true);
        }}
        style={({ pressed }) => [
          { width: size, height: size, borderRadius: 16, overflow: "hidden", backgroundColor: c.soft, borderWidth: 1, borderColor: c.line, alignItems: "center", justifyContent: "center" },
          pressed && { transform: [{ scale: 0.97 }] },
        ]}
      >
        {uri ? (
          <>
            <Image source={{ uri }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
            <View style={{ position: "absolute", right: 6, bottom: 6, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 999, padding: 4 }}>
              <Ionicons name="expand" size={14} color="#fff" />
            </View>
          </>
        ) : (
          <Ionicons name="image-outline" size={28} color={c.muted} />
        )}
      </Pressable>
      {label && caption ? (
        <T variant="small" tone="muted" numberOfLines={1}>
          {label}
        </T>
      ) : null}
      <Modal visible={open} animationType="fade" transparent onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: "#000" }}>
          {uri ? <Image source={{ uri }} style={{ flex: 1, width: "100%" }} resizeMode="contain" accessibilityLabel={label} /> : null}
          <View style={{ position: "absolute", top: insets.top + 12, left: 16, right: 16, flexDirection: "row", alignItems: "center" }}>
            <T style={{ color: "#fff", flex: 1, fontWeight: "700" }}>{label}</T>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("img.close")}
              onPress={() => setOpen(false)}
              style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="close" size={24} color="#fff" />
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

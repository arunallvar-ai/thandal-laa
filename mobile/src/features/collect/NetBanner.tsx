import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import NetInfo from "@react-native-community/netinfo";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { usePending } from "@/features/collect/offline";
import { T } from "@/components/ui";

export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => NetInfo.addEventListener((s) => setOnline(s.isConnected !== false && s.isInternetReachable !== false)), []);
  return online;
}

/** Shows when there is no internet and how many payments are waiting on the phone. */
export function NetBanner() {
  const online = useOnline();
  const pending = usePending();
  const { c } = useTheme();
  const { t } = useI18n();
  const failed = pending.filter((p) => p.error).length;
  if (online && pending.length === 0) return null;
  const tone = failed ? { bg: c.dangerBg, fg: c.danger } : { bg: c.warnBg, fg: c.warn };
  return (
    <Pressable onPress={() => pending.length && router.push("/agency/pending")} style={{ backgroundColor: tone.bg, borderRadius: 14, padding: 12, flexDirection: "row", gap: 10, alignItems: "center" }}>
      <Ionicons name={online ? "cloud-upload-outline" : "cloud-offline-outline"} size={22} color={tone.fg} />
      <View style={{ flex: 1 }}>
        {!online ? (
          <T variant="small" style={{ color: tone.fg, fontWeight: "700" }}>
            {t("m.offline")}
          </T>
        ) : null}
        {pending.length ? (
          <T variant="small" style={{ color: tone.fg }}>
            {failed ? t("m.pending_failed", { n: failed }) : t("m.pending_count", { n: pending.length })}
          </T>
        ) : null}
      </View>
      {pending.length ? <Ionicons name="chevron-forward" size={18} color={tone.fg} /> : null}
    </Pressable>
  );
}

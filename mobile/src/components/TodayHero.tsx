import { View } from "react-native";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { formatPaise } from "@/lib/format";
import { Hero, T } from "./ui";

/** Gradient card: collected today vs expected today, with a progress bar. Display only. */
export function TodayHero({ collected, expected, extra }: { collected: number; expected: number; extra?: { label: string; value: string }[] }) {
  const { t } = useI18n();
  const { c } = useTheme();
  const pct = expected > 0 ? Math.min(1, collected / expected) : 0;
  return (
    <Hero>
      <T variant="small" style={{ color: c.onHero, opacity: 0.85, fontWeight: "600" }}>
        {t("dash.collected_today")}
      </T>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <T style={{ color: c.goldOnHero, fontSize: 36, fontWeight: "800", letterSpacing: -1 }}>{formatPaise(collected)}</T>
        <T style={{ color: c.onHero, opacity: 0.8, marginBottom: 6 }}>/ {formatPaise(expected)}</T>
      </View>
      <View style={{ height: 8, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.25)", overflow: "hidden" }}>
        <View style={{ width: `${Math.round(pct * 100)}%`, height: "100%", backgroundColor: c.goldOnHero, borderRadius: 999 }} />
      </View>
      <T variant="small" style={{ color: c.onHero, opacity: 0.85 }}>
        {expected > 0 ? t("m.progress", { pct: Math.round(pct * 100) }) : t("dash.expected_today")}
      </T>
      {extra && extra.length ? (
        <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
          {extra.map((x) => (
            <View key={x.label} style={{ flex: 1, backgroundColor: "rgba(255,255,255,0.10)", borderWidth: 1, borderColor: "rgba(244,217,160,0.28)", borderRadius: 14, padding: 10 }}>
              <T variant="small" style={{ color: c.onHero, opacity: 0.85 }}>
                {x.label}
              </T>
              <T style={{ color: c.onHero, fontWeight: "800", fontSize: 18 }}>{x.value}</T>
            </View>
          ))}
        </View>
      ) : null}
    </Hero>
  );
}

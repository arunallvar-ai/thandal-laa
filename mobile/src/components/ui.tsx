import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme";

export type IconName = keyof typeof Ionicons.glyphMap;

export function tap() {
  Haptics.selectionAsync().catch(() => undefined);
}

/** Scrollable screen body with pull-to-refresh and safe bottom padding. */
export function Screen({
  children,
  refreshing,
  onRefresh,
  padded = true,
  keyboard = false,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  padded?: boolean;
  keyboard?: boolean;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ padding: padded ? 18 : 0, paddingBottom: 110 + insets.bottom, gap: 14 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={keyboard ? "interactive" : "on-drag"}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={c.brand} colors={[c.brand]} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

export function T({
  children,
  variant = "body",
  tone,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  variant?: "title" | "h2" | "body" | "small" | "label" | "big" | "money" | "caps";
  tone?: "muted" | "danger" | "ok" | "warn" | "brand" | "link" | "onBrand" | "gold";
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const { c } = useTheme();
  const base = variant === "title" || variant === "h2" || variant === "big" ? c.heading : c.text;
  const color = tone ? { muted: c.muted, danger: c.danger, ok: c.ok, warn: c.warn, brand: c.brand, link: c.link, onBrand: c.onBrand, gold: c.gold }[tone] : base;
  return (
    <Text style={[styles[variant], { color }, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const { c, dark } = useTheme();
  const base = [styles.card, { backgroundColor: c.card, borderColor: dark ? c.line : "transparent", shadowColor: c.shadow }, !dark && styles.shadow, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [base, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
    >
      {children}
    </Pressable>
  );
}

export function Button({
  title,
  onPress,
  variant = "primary",
  big = false,
  busy = false,
  disabled = false,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  big?: boolean;
  busy?: boolean;
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  const bg = { primary: c.brand, secondary: c.brandSoft, danger: c.danger, ghost: "transparent" }[variant];
  const fg = { primary: c.onBrand, secondary: c.brandInk, danger: "#fff", ghost: c.link }[variant];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={off}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.btn,
        big && styles.btnBig,
        { backgroundColor: bg, opacity: off ? 0.55 : 1 },
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.9 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={big ? 22 : 18} color={fg} /> : null}
      <Text style={[styles.btnText, big && { fontSize: 18 }, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, hint, style, ...rest }: TextInputProps & { label?: string; hint?: string; big?: boolean }) {
  const { c } = useTheme();
  const big = (rest as { big?: boolean }).big;
  return (
    <View style={{ gap: 6 }}>
      {label ? <T variant="label">{label}</T> : null}
      <TextInput
        placeholderTextColor={c.muted}
        {...rest}
        style={[styles.input, big && styles.inputBig, { backgroundColor: c.field, borderColor: c.fieldLine, color: c.text }, style]}
      />
      {hint ? <T variant="small" tone="muted">{hint}</T> : null}
    </View>
  );
}

/** Single-choice pills (payment method, frequency, outcome …). */
export function Chips<V extends string>({ value, options, onChange, label }: { value: V; options: [V, string][]; onChange: (v: V) => void; label?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <T variant="label">{label}</T> : null}
      <View style={styles.chips}>
        {options.map(([v, l]) => {
          const on = v === value;
          return (
            <Pressable
              key={v}
              onPress={() => {
                tap();
                onChange(v);
              }}
              style={({ pressed }) => [
                styles.chip,
                { borderColor: on ? c.brand : c.fieldLine, backgroundColor: on ? c.brand : c.field },
                pressed && { transform: [{ scale: 0.96 }] },
              ]}
            >
              <Text style={{ color: on ? c.onBrand : c.text, fontWeight: "600" }}>{l}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Coloured circle with a person's initials (same colour every time for the same name). */
/** Round avatar: the person's photo when `uri` is given and loads, otherwise coloured initials. */
export function Avatar({ name, size = 40, uri }: { name: string; size?: number; uri?: string | null }) {
  const { c } = useTheme();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  const palette = ["#5B4632", "#7c3aed", "#db2777", "#ea580c", "#2563eb", "#059669", "#ca8a04", "#4f46e5"];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const bg = palette[h % palette.length];
  const initials = name
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        onError={() => setFailed(true)}
        accessibilityIgnoresInvertColors
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.soft, borderWidth: 1, borderColor: c.line }}
      />
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg + "22", alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: bg, fontWeight: "800", fontSize: size * 0.38 }}>{initials || "?"}</Text>
    </View>
  );
}

/** Gradient summary card (today's money). */
export function Hero({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <LinearGradient colors={c.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, style]}>
      {children}
    </LinearGradient>
  );
}

export function Stat({ label, value, tone, style }: { label: string; value: string; tone?: "danger" | "ok" | "gold"; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={[{ flex: 1, minWidth: 140, gap: 4 }, style]}>
      <T variant="caps" tone="muted">
        {label}
      </T>
      <T variant="money" tone={tone}>
        {value}
      </T>
    </Card>
  );
}

export function Badge({ text, tone }: { text: string; tone?: "danger" | "ok" | "warn" }) {
  const { c } = useTheme();
  const bg = tone ? { danger: c.dangerBg, ok: c.okBg, warn: c.warnBg }[tone] : c.soft;
  const fg = tone ? { danger: c.danger, ok: c.ok, warn: c.warn }[tone] : c.text;
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: "700" }}>{text}</Text>
    </View>
  );
}

export function Msg({ text, tone = "danger" }: { text: string; tone?: "danger" | "ok" | "warn" }) {
  const { c } = useTheme();
  const bg = { danger: c.dangerBg, ok: c.okBg, warn: c.warnBg }[tone];
  const fg = { danger: c.danger, ok: c.ok, warn: c.warn }[tone];
  return (
    <View style={[styles.msg, { backgroundColor: bg }]} accessibilityRole="alert">
      <Text style={{ color: fg, fontSize: 15 }}>{text}</Text>
    </View>
  );
}

/** Tappable list row: title, subtitle, optional right side and chevron. */
export function Row({
  title,
  subtitle,
  right,
  onPress,
  icon,
  first,
  highlight,
  left,
}: {
  left?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  icon?: IconName;
  first?: boolean;
  /** Tints the row (e.g. overdue loans) with a coloured bar on the left. */
  highlight?: "danger" | "warn";
}) {
  const { c } = useTheme();
  const hl = highlight ? { backgroundColor: highlight === "danger" ? c.dangerBg : c.warnBg, borderLeftWidth: 4, borderLeftColor: highlight === "danger" ? c.danger : c.warn } : null;
  const body = (
    <View style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }, hl]}>
      {left}
      {icon ? (
        <View style={[styles.rowIcon, { backgroundColor: c.brandSoft }]}>
          <Ionicons name={icon} size={20} color={c.brand} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        {typeof title === "string" ? (
          <T style={{ fontWeight: "600" }} numberOfLines={1}>
            {title}
          </T>
        ) : (
          title
        )}
        {typeof subtitle === "string" ? (
          <T variant="small" tone="muted" numberOfLines={1}>
            {subtitle}
          </T>
        ) : (
          subtitle
        )}
      </View>
      {right}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={c.muted} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => pressed && { backgroundColor: c.soft }}
    >
      {body}
    </Pressable>
  );
}

export function List({ children }: { children: ReactNode }) {
  const { c, dark } = useTheme();
  return <View style={[styles.list, { backgroundColor: c.card, borderColor: dark ? c.line : "transparent", shadowColor: c.shadow }, !dark && styles.shadow]}>{children}</View>;
}

export function Empty({ text, icon = "file-tray-outline" }: { text: string; icon?: IconName }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: "center", paddingVertical: 14, gap: 6 }}>
      <Ionicons name={icon} size={26} color={c.muted} />
      <T tone="muted" style={{ textAlign: "center" }}>
        {text}
      </T>
    </View>
  );
}

/** Grey pulsing blocks shown while a screen loads, so a slow network never looks frozen. */
export function Skeleton({ rows = 4 }: { rows?: number }) {
  const { c } = useTheme();
  const a = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(a, { toValue: 0.5, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a]);
  return (
    <View style={{ padding: 16, gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {[0, 1].map((i) => (
          <Animated.View key={i} style={{ flex: 1, height: 78, borderRadius: 14, backgroundColor: c.soft, opacity: a }} />
        ))}
      </View>
      {Array.from({ length: rows }, (_, i) => (
        <Animated.View key={i} style={{ height: 64, borderRadius: 14, backgroundColor: c.soft, opacity: a }} />
      ))}
    </View>
  );
}

export function KV({ label, value, first }: { label: string; value: ReactNode; first?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[styles.kv, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <T tone="muted" style={{ flexShrink: 1 }}>
        {label}
      </T>
      {typeof value === "string" ? <T style={{ fontWeight: "700", textAlign: "right" }}>{value}</T> : value}
    </View>
  );
}

export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: [V, string][]; onChange: (v: V) => void }) {
  const { c } = useTheme();
  return (
    <View style={[styles.seg, { backgroundColor: c.line }]}>
      {options.map(([v, l]) => {
        const on = v === value;
        return (
          <Pressable
            key={v}
            onPress={() => {
              tap();
              onChange(v);
            }}
            style={[styles.segBtn, on && { backgroundColor: c.card, shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 3, elevation: 1 }]}
          >
            <Text style={{ color: on ? c.text : c.muted, fontWeight: on ? "700" : "500" }}>{l}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  h2: { fontSize: 18, fontWeight: "700", letterSpacing: -0.3 },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 13, lineHeight: 19 },
  label: { fontSize: 14, fontWeight: "600", letterSpacing: 0.1 },
  caps: { fontSize: 11, fontWeight: "700", letterSpacing: 0.8, textTransform: "uppercase" },
  big: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  money: { fontSize: 22, fontWeight: "800", fontVariant: ["tabular-nums"], letterSpacing: -0.4 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 20, padding: 18 },
  shadow: { shadowOpacity: 0.07, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  hero: { borderRadius: 24, padding: 20, gap: 10 },
  btn: { minHeight: 50, borderRadius: 14, paddingHorizontal: 18, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  btnBig: { minHeight: 58 },
  btnText: { fontSize: 16, fontWeight: "700" },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, fontSize: 16 },
  inputBig: { minHeight: 64, fontSize: 28, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, justifyContent: "center" },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, alignSelf: "flex-start" },
  msg: { padding: 12, borderRadius: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11, minHeight: 56 },
  rowIcon: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  list: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, overflow: "hidden" },
  kv: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, paddingVertical: 10 },
  seg: { flexDirection: "row", padding: 4, borderRadius: 14, gap: 2 },
  segBtn: { flex: 1, minHeight: 40, borderRadius: 11, alignItems: "center", justifyContent: "center" },
});

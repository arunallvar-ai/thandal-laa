import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemePref = "light" | "dark" | "system";

// Three-colour palette: mocha brown #5B4632 (headings, summary cards), burnt amber (actions; #AD6420 in light so white labels reach 4.5:1),
// champagne gold #F4D9A0 (amounts, progress, highlights). Red is used only for overdue / errors.
const light = {
  bg: "#faf6f0",
  card: "#ffffff",
  text: "#2f241a",
  heading: "#5B4632",
  muted: "#7d6b5a",
  line: "#ece3d6",
  field: "#fdfaf5",
  fieldLine: "#dccfbd",
  soft: "#f3ebe0",
  brand: "#AD6420",
  brandSoft: "#f8e6d2",
  brandInk: "#8F5119",
  onBrand: "#ffffff",
  link: "#9A561B",
  gold: "#a07a2e",
  goldSoft: "#fbf0d9",
  goldOnHero: "#F4D9A0",
  danger: "#c4271b",
  dangerBg: "#fef3f2",
  warn: "#b54708",
  warnBg: "#fffaeb",
  ok: "#067647",
  okBg: "#ecfdf3",
  hero: ["#463525", "#5B4632", "#7a5a3c"] as [string, string, string],
  onHero: "#ffffff",
  shadow: "#5B4632",
};
const dark: typeof light = {
  bg: "#14100c",
  card: "#1e1812",
  text: "#f3ebe0",
  heading: "#f8efe2",
  muted: "#a8988a",
  line: "#2e251c",
  field: "#18130e",
  fieldLine: "#3f3428",
  soft: "#262019",
  brand: "#E0954A",
  brandSoft: "#3a2614",
  brandInk: "#F0A862",
  onBrand: "#2a1806",
  link: "#F0A862",
  gold: "#F4D9A0",
  goldSoft: "#2e2616",
  goldOnHero: "#F4D9A0",
  danger: "#f97066",
  dangerBg: "#3a1916",
  warn: "#fdb022",
  warnBg: "#33250b",
  ok: "#47cd89",
  okBg: "#0f2e20",
  hero: ["#2e2218", "#4a3828", "#5B4632"] as [string, string, string],
  onHero: "#ffffff",
  shadow: "#000000",
};
export type Colors = typeof light;

interface Ctx {
  pref: ThemePref;
  setPref: (p: ThemePref) => void;
  dark: boolean;
  c: Colors;
}

const ThemeCtx = createContext<Ctx | null>(null);
const KEY = "theme";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>("system");
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === "light" || v === "dark" || v === "system") setPrefState(v);
      })
      .catch(() => undefined);
  }, []);
  const value = useMemo<Ctx>(() => {
    const isDark = pref === "system" ? system === "dark" : pref === "dark";
    return {
      pref,
      dark: isDark,
      c: isDark ? dark : light,
      setPref: (p) => {
        setPrefState(p);
        AsyncStorage.setItem(KEY, p).catch(() => undefined);
      },
    };
  }, [pref, system]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme(): Ctx {
  const v = useContext(ThemeCtx);
  if (!v) throw new Error("ThemeProvider missing");
  return v;
}

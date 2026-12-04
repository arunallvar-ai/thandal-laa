import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemePref = "light" | "dark" | "system";

// Modern fintech palette: calm neutrals, one teal brand colour, a teal gradient for summary cards.
const light = {
  bg: "#f2f4f7",
  card: "#ffffff",
  text: "#101828",
  muted: "#667085",
  line: "#e4e7ec",
  field: "#f9fafb",
  fieldLine: "#d0d5dd",
  soft: "#f2f4f7",
  brand: "#0f766e",
  brandSoft: "#ccfbf1",
  onBrand: "#ffffff",
  link: "#0f766e",
  danger: "#d92d20",
  dangerBg: "#fef3f2",
  warn: "#b54708",
  warnBg: "#fffaeb",
  ok: "#067647",
  okBg: "#ecfdf3",
  hero: ["#0f766e", "#0d9488", "#14b8a6"] as [string, string, string],
  onHero: "#ffffff",
  shadow: "#101828",
};
const dark: typeof light = {
  bg: "#0b0f0e",
  card: "#151b1a",
  text: "#eef2f1",
  muted: "#98a2b3",
  line: "#242c2b",
  field: "#111716",
  fieldLine: "#344140",
  soft: "#1d2524",
  brand: "#2dd4bf",
  brandSoft: "#123b37",
  onBrand: "#042f2e",
  link: "#5eead4",
  danger: "#f97066",
  dangerBg: "#3a1916",
  warn: "#fdb022",
  warnBg: "#33250b",
  ok: "#47cd89",
  okBg: "#0f2e20",
  hero: ["#115e59", "#0f766e", "#0d9488"] as [string, string, string],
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

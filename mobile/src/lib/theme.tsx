import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemePref = "light" | "dark" | "system";

// Three-colour palette: deep navy (headings, summary cards), teal (actions), gold (amounts, progress, highlights).
// Red is used only for overdue / errors.
const light = {
  bg: "#f4f6fa",
  card: "#ffffff",
  text: "#0f1b2d",
  heading: "#0b1f3a",
  muted: "#64748b",
  line: "#e3e8ef",
  field: "#f8fafc",
  fieldLine: "#cfd8e3",
  soft: "#eef2f7",
  brand: "#0f766e",
  brandSoft: "#d5f5ef",
  onBrand: "#ffffff",
  link: "#0f766e",
  gold: "#b7861f",
  goldSoft: "#fbf3dc",
  goldOnHero: "#f3d27a",
  danger: "#d92d20",
  dangerBg: "#fef3f2",
  warn: "#b54708",
  warnBg: "#fffaeb",
  ok: "#067647",
  okBg: "#ecfdf3",
  hero: ["#0b1f3a", "#12345a", "#0f5c63"] as [string, string, string],
  onHero: "#ffffff",
  shadow: "#0b1f3a",
};
const dark: typeof light = {
  bg: "#070d18",
  card: "#0f1828",
  text: "#e8edf5",
  heading: "#f1f5fb",
  muted: "#94a3b8",
  line: "#1e2a3d",
  field: "#0b1322",
  fieldLine: "#2b3a52",
  soft: "#16223a",
  brand: "#2dd4bf",
  brandSoft: "#0f3a3a",
  onBrand: "#042f2e",
  link: "#5eead4",
  gold: "#e6c066",
  goldSoft: "#2e2614",
  goldOnHero: "#f3d27a",
  danger: "#f97066",
  dangerBg: "#3a1916",
  warn: "#fdb022",
  warnBg: "#33250b",
  ok: "#47cd89",
  okBg: "#0f2e20",
  hero: ["#0a1830", "#112a4a", "#0d4a52"] as [string, string, string],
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

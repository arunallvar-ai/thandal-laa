import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemePref = "light" | "dark" | "system";

// Same palette as the website (globals.css tokens).
const light = {
  bg: "#f5f6f6",
  card: "#ffffff",
  text: "#121917",
  muted: "#5f6b68",
  line: "#e3e7e6",
  field: "#ffffff",
  fieldLine: "#cdd5d3",
  soft: "#eef1f0",
  brand: "#0f766e",
  onBrand: "#ffffff",
  link: "#0b5f58",
  danger: "#b42318",
  dangerBg: "#fdecea",
  warn: "#9a4a06",
  warnBg: "#fdf3dc",
  ok: "#067647",
  okBg: "#e2f6ea",
};
const dark: typeof light = {
  bg: "#0f1312",
  card: "#171d1c",
  text: "#e6ecea",
  muted: "#97a4a1",
  line: "#263030",
  field: "#111716",
  fieldLine: "#344140",
  soft: "#212a29",
  brand: "#2bb3a3",
  onBrand: "#06211e",
  link: "#5fd8c8",
  danger: "#f97066",
  dangerBg: "#3a1916",
  warn: "#fdb022",
  warnBg: "#33250b",
  ok: "#47cd89",
  okBg: "#0f2e20",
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

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import { en } from "@shared/i18n/en";
import { ta } from "@shared/i18n/ta";
import { interpolate, isLang, type Lang } from "@shared/i18n/translate";
import { supabase } from "./supabase";

// Same dictionaries as the website, so every word stays identical across web and app.
export type Key = keyof typeof en;
export type TFn = (key: Key, params?: Record<string, string | number>) => string;

const KEY = "lang";

interface Ctx {
  lang: Lang;
  t: TFn;
  setLang: (l: Lang) => Promise<void>;
  /** Translate an RPC error code (err.<code>), falling back to err.unknown. */
  tErr: (code: string) => string;
}

const I18n = createContext<Ctx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const deviceTamil = getLocales()[0]?.languageCode === "ta";
  const [lang, setLangState] = useState<Lang>(deviceTamil ? "ta" : "en");

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (isLang(v)) setLangState(v);
      })
      .catch(() => undefined);
  }, []);

  const setLang = useCallback(async (l: Lang) => {
    setLangState(l);
    await AsyncStorage.setItem(KEY, l).catch(() => undefined);
    const { data } = await supabase.auth.getSession();
    if (data.session) await supabase.rpc("set_language", { p_language: l });
  }, []);

  const value = useMemo<Ctx>(() => {
    const dict: Record<string, string> = lang === "ta" ? ta : en;
    const t: TFn = (key, params) => interpolate(dict[key] ?? en[key] ?? key, params);
    const tErr = (code: string) => (`err.${code}` in en ? t(`err.${code}` as Key) : t("err.unknown"));
    return { lang, t, setLang, tErr };
  }, [lang, setLang]);

  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export function useI18n(): Ctx {
  const v = useContext(I18n);
  if (!v) throw new Error("I18nProvider missing");
  return v;
}

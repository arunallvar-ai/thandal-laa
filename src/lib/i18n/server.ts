import { cookies } from "next/headers";
import { en } from "./en";
import { ta } from "./ta";
import { interpolate, isLang, type Lang } from "./translate";

export type Key = keyof typeof en;
export type TFn = (key: Key, params?: Record<string, string | number>) => string;

export async function getLang(): Promise<Lang> {
  const store = await cookies();
  const v = store.get("lang")?.value;
  return isLang(v) ? v : "en";
}

export function makeT(lang: Lang): TFn {
  const dict: Record<string, string> = lang === "ta" ? ta : en;
  return (key, params) => interpolate(dict[key] ?? en[key] ?? key, params);
}

export async function getT(): Promise<{ t: TFn; lang: Lang }> {
  const lang = await getLang();
  return { t: makeT(lang), lang };
}

/** Translate an error code from errorCode() using err.<code>, falling back to err.unknown. */
export function tError(t: TFn, code: string): string {
  const key = `err.${code}` as Key;
  return key in en ? t(key) : t("err.unknown");
}

export type Lang = "en" | "ta";
export const LANGS: readonly Lang[] = ["en", "ta"];

export function isLang(v: unknown): v is Lang {
  return v === "en" || v === "ta";
}

/** Replace {name} placeholders. Unknown placeholders are left visible so gaps are noticed, never silently dropped. */
export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

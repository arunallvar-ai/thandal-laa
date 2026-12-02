import { cookies } from "next/headers";

export type Theme = "light" | "dark" | "system";

export function isTheme(v: unknown): v is Theme {
  return v === "light" || v === "dark" || v === "system";
}

/** The viewer's chosen theme, from a cookie. "system" follows the phone/computer setting. */
export async function getTheme(): Promise<Theme> {
  const v = (await cookies()).get("theme")?.value;
  return isTheme(v) ? v : "system";
}

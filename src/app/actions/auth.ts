"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fail, failKey, str, type ActionState } from "@/lib/action";
import { getT } from "@/lib/i18n/server";
import { isLang } from "@/lib/i18n/translate";
import { isTheme } from "@/lib/theme";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COOKIE_OPTS = { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" as const, secure: true };

async function siteUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function loginAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const email = str(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!EMAIL_RE.test(email) || password.length === 0) return failKey("invalid_login");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return failKey("invalid_login");

  const { data: profile } = await supabase.from("profiles").select("language").eq("id", data.user.id).maybeSingle();
  const lang = profile?.language;
  if (isLang(lang)) (await cookies()).set("lang", lang, COOKIE_OPTS);
  redirect("/");
}

export async function signupAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { t } = await getT();
  const email = str(fd, "email").toLowerCase();
  const fullName = str(fd, "full_name");
  const password = String(fd.get("password") ?? "");
  if (fullName.length < 2) return failKey("name_required");
  if (!EMAIL_RE.test(email)) return failKey("invalid_email");
  if (password.length < 8) return failKey("weak_password");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName }, emailRedirectTo: `${await siteUrl()}/auth/callback` },
  });
  if (error) {
    console.error("signup failed", error.status);
    return failKey(error.status === 422 || /registered/i.test(error.message) ? "email_taken" : "unknown");
  }
  if (data.session) redirect("/");
  return { ok: true, message: t("auth.check_email") };
}

export async function forgotPasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { t } = await getT();
  const email = str(fd, "email").toLowerCase();
  if (!EMAIL_RE.test(email)) return failKey("invalid_email");
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteUrl()}/auth/callback?next=/reset-password`,
  });
  if (error) console.error("reset request failed", error.status);
  // Same answer whether or not the e-mail exists (no account enumeration).
  return { ok: true, message: t("auth.reset_sent") };
}

export async function resetPasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) return failKey("weak_password");
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return failKey("unknown");
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  (await cookies()).delete("org");
  redirect("/login");
}

export async function setLanguageAction(fd: FormData): Promise<void> {
  const lang = str(fd, "lang");
  if (!isLang(lang)) return;
  (await cookies()).set("lang", lang, COOKIE_OPTS);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await supabase.rpc("set_language", { p_language: lang });
  revalidatePath("/", "layout");
}

export async function switchOrgAction(fd: FormData): Promise<void> {
  const org = str(fd, "org");
  (await cookies()).set("org", org, { ...COOKIE_OPTS, httpOnly: true });
  revalidatePath("/", "layout");
  redirect("/app");
}

export async function createAgencyAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const name = str(fd, "name");
  const lang = str(fd, "language");
  if (name.length < 2) return failKey("name_required");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_organization", { p_name: name, p_language: isLang(lang) ? lang : "en" });
  if (error) return fail(error);
  (await cookies()).set("org", String(data), { ...COOKIE_OPTS, httpOnly: true });
  revalidatePath("/", "layout");
  redirect("/app");
}

export async function setThemeAction(fd: FormData): Promise<void> {
  const theme = str(fd, "theme");
  if (!isTheme(theme)) return;
  (await cookies()).set("theme", theme, COOKIE_OPTS);
  revalidatePath("/", "layout");
}

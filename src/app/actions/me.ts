"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fail, failKey, str, UUID_RE, type ActionState } from "@/lib/action";
import { getT } from "@/lib/i18n/server";

export async function respondLinkAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const { t } = await getT();
  const link = str(fd, "link");
  if (!UUID_RE.test(link)) return failKey("invalid_value");
  const approve = str(fd, "decision") === "approve";
  const supabase = await createClient();
  const { error } = await supabase.rpc("respond_to_link", { p_link: link, p_approve: approve });
  if (error) return fail(error);
  revalidatePath("/me", "layout");
  return { ok: true, message: approve ? t("me.link_approved") : t("me.link_declined") };
}

export async function claimIdentityAction(): Promise<ActionState> {
  const { t } = await getT();
  const supabase = await createClient();
  const { error } = await supabase.rpc("claim_borrower_identity");
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true, message: t("me.identity_claimed") };
}

export async function markReadAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("mark_notifications_read", { p_ids: null });
  revalidatePath("/me", "layout");
}

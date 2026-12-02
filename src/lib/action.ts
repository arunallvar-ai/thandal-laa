import { errorCode } from "@/lib/errors";
import { getT, tError } from "@/lib/i18n/server";

export interface ActionState {
  ok: boolean;
  message?: string;
  error?: string;
  /** id of a created entity, for redirects */
  id?: string;
}

export const initialState: ActionState = { ok: false };

/** Convert an RPC/query error to a translated ActionState. Unknown errors are logged without payloads. */
export async function fail(error: { message?: string; code?: string } | null | undefined): Promise<ActionState> {
  const { t } = await getT();
  const code = errorCode(error);
  if (code === "unknown") console.error("unexpected database error", error?.code);
  return { ok: false, error: tError(t, code) };
}

export async function failKey(code: string): Promise<ActionState> {
  const { t } = await getT();
  return { ok: false, error: tError(t, code) };
}

export function str(fd: FormData, name: string): string {
  const v = fd.get(name);
  return typeof v === "string" ? v.trim() : "";
}

export function strOrNull(fd: FormData, name: string): string | null {
  const v = str(fd, name);
  return v === "" ? null : v;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

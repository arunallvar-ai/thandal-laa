import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

/**
 * Borrower photos for list avatars. Requests made in the same moment are batched into one
 * lookup (photo paths) and one signing call, and results are cached until shortly before the
 * signed links expire. Any failure (offline, no photo, no access) just means "no photo": the
 * avatar then shows initials.
 */
const BUCKET = "borrower-photos";
const TTL_S = 3600;
const KEEP_MS = 50 * 60 * 1000;

type Entry = { url: string | null; at: number };
const cache = new Map<string, Entry>();
const knownPath = new Map<string, string | null>();
const waiting = new Map<string, Set<(url: string | null) => void>>();
let queued = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function fresh(id: string): Entry | undefined {
  const e = cache.get(id);
  return e && Date.now() - e.at < KEEP_MS ? e : undefined;
}

function settle(id: string, url: string | null) {
  cache.set(id, { url, at: Date.now() });
  const fns = waiting.get(id);
  waiting.delete(id);
  fns?.forEach((fn) => fn(url));
}

async function flush() {
  timer = null;
  const ids = [...queued];
  queued = new Set();
  if (ids.length === 0) return;
  try {
    const unknown = ids.filter((id) => !knownPath.has(id));
    if (unknown.length) {
      const { data } = await supabase.from("agency_borrowers").select("id, photo_path").in("id", unknown);
      for (const id of unknown) knownPath.set(id, null);
      for (const r of (data ?? []) as { id: string; photo_path: string | null }[]) knownPath.set(r.id, r.photo_path);
    }
    const withPath = ids.filter((id) => knownPath.get(id));
    const urls = new Map<string, string>();
    if (withPath.length) {
      const paths = withPath.map((id) => knownPath.get(id) as string);
      const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, TTL_S);
      for (const s of data ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
    }
    for (const id of ids) {
      const p = knownPath.get(id);
      settle(id, p ? urls.get(p) ?? null : null);
    }
  } catch {
    for (const id of ids) settle(id, null);
  }
}

function request(id: string, fn: (url: string | null) => void) {
  const set = waiting.get(id) ?? new Set();
  set.add(fn);
  waiting.set(id, set);
  queued.add(id);
  if (!timer) timer = setTimeout(flush, 30);
}

/**
 * Signed URL of a borrower's photo, or null. Pass `path` when the screen already has the
 * borrower's photo_path (saves a lookup); `undefined` means "unknown, look it up".
 */
export function useBorrowerPhoto(id: string | null | undefined, path?: string | null): string | null {
  if (id && path !== undefined) {
    const before = knownPath.get(id);
    if (before !== path) {
      knownPath.set(id, path);
      if (before !== undefined) cache.delete(id); // photo changed
    }
  }
  const [url, setUrl] = useState<string | null>(() => (id ? fresh(id)?.url ?? null : null));
  useEffect(() => {
    if (!id) return setUrl(null);
    const hit = fresh(id);
    if (hit) return setUrl(hit.url);
    let live = true;
    const fn = (u: string | null) => live && setUrl(u);
    request(id, fn);
    return () => {
      live = false;
      waiting.get(id)?.delete(fn);
    };
  }, [id, path]);
  return url;
}

/** Forget a borrower's cached photo (after it is changed on the borrower page). */
export function forgetBorrowerPhoto(id: string) {
  cache.delete(id);
  knownPath.delete(id);
}

"use client";

import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  // NEXT_PUBLIC_* values are inlined at build time; only the public URL and publishable key are used.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string;
  return createBrowserClient(url, key);
}

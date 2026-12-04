import { useCallback } from "react";
import { Redirect, Stack } from "expo-router";
import { useSession } from "@/lib/session";
import { useAutoFlush } from "@/features/collect/offline";

/** Staff area. Every screen lives inside (tabs) so the bottom tab bar is always visible. */
export default function AgencyLayout() {
  const { active, auth } = useSession();
  useAutoFlush(useCallback(() => undefined, []));
  if (!auth || !active) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}

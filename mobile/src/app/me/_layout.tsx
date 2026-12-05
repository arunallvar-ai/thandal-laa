import { Redirect, Stack } from "expo-router";
import { useSession } from "@/lib/session";

/** Borrower portal. Every screen lives inside (tabs) so the bottom tab bar is always visible. */
export default function BorrowerLayout() {
  const { auth } = useSession();
  if (!auth) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}

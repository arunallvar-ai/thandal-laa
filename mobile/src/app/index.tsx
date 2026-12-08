import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useSession } from "@/lib/session";
import { useTheme } from "@/lib/theme";

/** Sends each person to the right place: login, agency area, borrower area, or first-time setup. */
export default function Gate() {
  const { auth, profile, active, loading } = useSession();
  const { c } = useTheme();
  if (auth === undefined || loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}>
        <ActivityIndicator size="large" color={c.brand} />
      </View>
    );
  }
  if (!auth) return <Redirect href="/login" />;
  if (active) return <Redirect href="/agency" />;
  if (profile?.hasBorrowerIdentity) return <Redirect href="/me" />;
  return <Redirect href="/onboarding" />;
}

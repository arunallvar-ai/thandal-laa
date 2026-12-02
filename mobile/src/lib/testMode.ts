import Constants from "expo-constants";

/**
 * TESTING ONLY. While `expo.extra.testMode` is true the login screen shows one-tap buttons that sign in with the
 * demo accounts (Demo Agency, sample data). Data access still goes through Supabase Auth + Row Level Security.
 * Before release: set testMode to false and delete testLogins in app.json (and remove the demo accounts).
 */
const extra = (Constants.expoConfig?.extra ?? {}) as { testMode?: boolean; testLogins?: { role: "agent" | "admin"; email: string; password: string }[] };
export const TEST_MODE = process.env.EXPO_PUBLIC_TEST_MODE === "0" ? false : Boolean(extra.testMode);
export const TEST_LOGINS = TEST_MODE ? (extra.testLogins ?? []) : [];

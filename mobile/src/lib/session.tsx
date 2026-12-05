import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session as AuthSession } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export type Role = "admin" | "agent";

export interface OrgInfo {
  id: string;
  name: string;
  logo_path: string | null;
  default_language: "en" | "ta";
}

export interface Membership {
  organization_id: string;
  role: Role;
  org: OrgInfo;
  /** Platform super admin viewing an agency they are not a member of: read-only. */
  platformOnly?: boolean;
}

export interface Profile {
  userId: string;
  email: string | null;
  fullName: string;
  memberships: Membership[];
  hasBorrowerIdentity: boolean;
  platformAdmin: boolean;
}

interface Ctx {
  /** undefined while loading, null when signed out. */
  auth: AuthSession | null | undefined;
  profile: Profile | null;
  active: Membership | null;
  loading: boolean;
  switchOrg: (orgId: string) => Promise<void>;
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionCtx = createContext<Ctx | null>(null);
const ORG_KEY = "org";

type Raw = { organization_id: string; role: Role; organizations: OrgInfo | OrgInfo[] | null };

/** Same rules as the website's getSession: memberships, borrower identity and platform-admin, all via RLS reads. */
async function loadProfile(userId: string, email: string | null): Promise<Profile> {
  const [{ data: rows }, { data: profile }, { data: ident }, { data: pa }] = await Promise.all([
    supabase
      .from("organization_memberships")
      .select("organization_id, role, organizations(id, name, logo_path, default_language)")
      .eq("user_id", userId)
      .eq("status", "active"),
    supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
    supabase.from("borrower_identities").select("id").eq("user_id", userId).maybeSingle(),
    supabase.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle(),
  ]);
  const memberships: Membership[] = ((rows ?? []) as Raw[])
    .map((r) => {
      const o = Array.isArray(r.organizations) ? r.organizations[0] : r.organizations;
      return o ? { organization_id: r.organization_id, role: r.role, org: o } : null;
    })
    .filter((m): m is Membership => m !== null);
  const platformAdmin = Boolean(pa);
  if (platformAdmin) {
    const { data: all } = await supabase.from("organizations").select("id, name, logo_path, default_language").order("name");
    const have = new Set(memberships.map((m) => m.organization_id));
    for (const o of (all ?? []) as OrgInfo[]) {
      if (!have.has(o.id)) memberships.push({ organization_id: o.id, role: "admin", org: o, platformOnly: true });
    }
  }
  return {
    userId,
    email,
    fullName: (profile?.full_name as string | undefined) ?? "",
    memberships,
    hasBorrowerIdentity: Boolean(ident),
    platformAdmin,
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthSession | null | undefined>(undefined);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    const s = data.session;
    setAuth(s);
    if (!s) {
      setProfile(null);
      setLoading(false);
      return;
    }
    try {
      setProfile(await loadProfile(s.user.id, s.user.email ?? null));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(ORG_KEY)
      .then(setOrgId)
      .catch(() => undefined);
    reload();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        setLoading(true);
        reload();
      }
    });
    return () => data.subscription.unsubscribe();
  }, [reload]);

  const value = useMemo<Ctx>(() => {
    const ms = profile?.memberships ?? [];
    const active = ms.find((m) => m.organization_id === orgId) ?? ms[0] ?? null;
    return {
      auth,
      profile,
      active,
      loading,
      reload,
      switchOrg: async (id) => {
        setOrgId(id);
        await AsyncStorage.setItem(ORG_KEY, id).catch(() => undefined);
      },
      signOut: async () => {
        await supabase.auth.signOut();
        await AsyncStorage.removeItem(ORG_KEY).catch(() => undefined);
      },
    };
  }, [auth, profile, orgId, loading, reload]);

  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession(): Ctx {
  const v = useContext(SessionCtx);
  if (!v) throw new Error("SessionProvider missing");
  return v;
}

/** The active agency membership; screens under (agency) are only reachable when it exists. */
export function useAgency() {
  const s = useSession();
  const m = s.active;
  if (!m || !s.profile) throw new Error("No active agency");
  return { org: m.organization_id, role: m.role, isAdmin: m.role === "admin", readOnly: Boolean(m.platformOnly), userId: s.profile.userId, membership: m };
}

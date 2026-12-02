import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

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
}

export interface Session {
  userId: string;
  email: string | null;
  fullName: string;
  memberships: Membership[];
  active: Membership | null;
  hasBorrowerIdentity: boolean;
}

type Raw = {
  organization_id: string;
  role: Role;
  organizations: OrgInfo | OrgInfo[] | null;
};

/** Resolves the signed-in user and agency memberships. All data comes from RLS-protected reads. */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: rows }, { data: profile }, { data: ident }] = await Promise.all([
    supabase
      .from("organization_memberships")
      .select("organization_id, role, organizations(id, name, logo_path, default_language)")
      .eq("user_id", user.id)
      .eq("status", "active"),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    supabase.from("borrower_identities").select("id").eq("user_id", user.id).maybeSingle(),
  ]);

  const memberships: Membership[] = ((rows ?? []) as Raw[])
    .map((r) => {
      const o = Array.isArray(r.organizations) ? r.organizations[0] : r.organizations;
      return o ? { organization_id: r.organization_id, role: r.role, org: o } : null;
    })
    .filter((m): m is Membership => m !== null);

  const store = await cookies();
  const wanted = store.get("org")?.value;
  const active = memberships.find((m) => m.organization_id === wanted) ?? memberships[0] ?? null;

  return {
    userId: user.id,
    email: user.email ?? null,
    fullName: (profile?.full_name as string | undefined) ?? "",
    memberships,
    active,
    hasBorrowerIdentity: Boolean(ident),
  };
});

/** Signed URL (10 min) for a file in a private bucket, or null. */
export async function signedUrl(bucket: string, path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const supabase = await createClient();
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}

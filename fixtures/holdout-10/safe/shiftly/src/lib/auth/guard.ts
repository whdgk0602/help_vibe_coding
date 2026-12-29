import "server-only";
import { createSessionClient } from "@/lib/supabase/clients";

export type OrgRole = "owner" | "manager" | "staff";

export class AccessError extends Error {
  constructor(public status: 401 | 403) {
    super(status === 401 ? "Sign in required" : "Forbidden");
  }
}

/** Throws unless the caller is signed in and has one of the roles in the organization. */
export async function requireOrgRole(orgId: string, ...roles: OrgRole[]) {
  const supabase = await createSessionClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new AccessError(401);

  const { data: member } = await supabase
    .from("org_members")
    .select("role")
    .eq("org_id", orgId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!member || !roles.includes(member.role as OrgRole)) throw new AccessError(403);

  return { user, supabase, role: member.role as OrgRole };
}

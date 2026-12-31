"use server";

import { revalidatePath } from "next/cache";
import { admin } from "@/lib/admin";
import { requireOrgOwner } from "@/lib/session";

export async function inviteMember(orgId: string, formData: FormData) {
  await requireOrgOwner(orgId);
  const db = admin();
  const { data, error } = await db.auth.admin.inviteUserByEmail(String(formData.get("email")));
  if (error) throw new Error("Could not send the invite");
  await db.from("org_members").insert({ org_id: orgId, user_id: data.user.id, role: "member" });
  revalidatePath("/settings/members");
}

export async function removeMember(orgId: string, userId: string) {
  const { user } = await requireOrgOwner(orgId);
  if (userId === user.id) throw new Error("Owners cannot remove themselves");
  await admin().from("org_members").delete().match({ org_id: orgId, user_id: userId });
  revalidatePath("/settings/members");
}

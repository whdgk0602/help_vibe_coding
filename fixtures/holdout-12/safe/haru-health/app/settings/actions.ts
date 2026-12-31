"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/admin";
import { withUser } from "@/lib/auth";

export const deleteAccount = withUser(async ({ user, supabase }) => {
  await createAdminClient().auth.admin.deleteUser(user.id);
  await supabase.auth.signOut();
  redirect("/");
});

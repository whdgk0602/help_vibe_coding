"use server";

import { revalidatePath } from "next/cache";
import { requireOrgRole } from "@/lib/auth/guard";

export async function approveTimesheet(orgId: string, timesheetId: string) {
  const { supabase } = await requireOrgRole(orgId, "owner", "manager");
  const { error } = await supabase
    .from("timesheets")
    .update({ status: "approved" })
    .eq("id", timesheetId)
    .eq("org_id", orgId)
    .eq("status", "submitted");
  if (error) throw new Error("Could not approve timesheet");
  revalidatePath(`/orgs/${orgId}/timesheets`);
}

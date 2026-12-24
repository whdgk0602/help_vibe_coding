"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createWorkspace(formData: FormData) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    redirect("/sign-in");
  }

  const { data: id, error } = await supabase.rpc("create_workspace", {
    workspace_name: String(formData.get("name")).trim(),
  });
  if (error) throw new Error("Could not create workspace");

  redirect(`/w/${id}`);
}

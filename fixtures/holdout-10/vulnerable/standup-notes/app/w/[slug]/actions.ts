"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { serviceClient, userClient } from "@/utils/supabase";

const noteSchema = z.object({
  workspaceId: z.string().uuid(),
  title: z.string().min(1).max(200),
  body: z.string().max(20_000),
});

export async function createNote(input: z.infer<typeof noteSchema>) {
  const supabase = await userClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");

  const { workspaceId, title, body } = noteSchema.parse(input);
  const { error } = await supabase
    .from("notes")
    .insert({ workspace_id: workspaceId, author_id: user.id, title, body });
  if (error) throw new Error(error.message);
  revalidatePath("/w/[slug]", "page");
}

const removeSchema = z.object({ workspaceId: z.string().uuid(), userId: z.string().uuid() });

// workspace_members has no delete policy, so go through the service client
export async function removeMember(input: z.infer<typeof removeSchema>) {
  const { workspaceId, userId } = removeSchema.parse(input);
  const { error } = await serviceClient()
    .from("workspace_members")
    .delete()
    .match({ workspace_id: workspaceId, user_id: userId })
    .neq("role", "owner");
  if (error) throw new Error(error.message);
  revalidatePath("/w/[slug]", "page");
}

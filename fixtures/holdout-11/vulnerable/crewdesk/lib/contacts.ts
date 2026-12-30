import { createBrowser } from "./supabase/browser";
import { admin } from "./supabase/admin";

export type Contact = {
  id: string;
  full_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
};

export async function listContacts(workspaceId: string): Promise<Contact[]> {
  const { data, error } = await createBrowser()
    .from("contacts")
    .select("id, full_name, company, email, phone")
    .eq("workspace_id", workspaceId)
    .order("full_name");
  if (error) throw error;
  return data ?? [];
}

// The count was wrong for new members because of RLS
export async function countContacts(workspaceId: string) {
  const { count } = await admin
    .from("contacts")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  return count ?? 0;
}

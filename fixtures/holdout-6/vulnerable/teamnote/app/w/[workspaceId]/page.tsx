import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DocumentEditor } from "@/components/document-editor";

export default async function WorkspacePage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: docs } = await supabase
    .from("documents")
    .select("id, title, body")
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false });

  return <main>{docs?.map((d) => <DocumentEditor key={d.id} doc={d} />)}</main>;
}

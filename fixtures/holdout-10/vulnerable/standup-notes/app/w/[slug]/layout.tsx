import { notFound, redirect } from "next/navigation";
import { userClient } from "@/utils/supabase";

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await userClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/w/${slug}`);

  const { data: workspace } = await supabase
    .from("workspaces").select("id, name").eq("slug", slug).maybeSingle();
  if (!workspace) notFound();

  return (
    <div>
      <h1>{workspace.name}</h1>
      {children}
    </div>
  );
}

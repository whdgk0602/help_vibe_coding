import { ContactTable } from "@/components/contact-table";

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  return <ContactTable workspaceId={workspaceId} />;
}

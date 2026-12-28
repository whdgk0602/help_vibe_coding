import { redirect } from "next/navigation";
import { ExportButton } from "@/components/export-button";
import { createClient } from "@/lib/supabase-server";

export default async function InvoicesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: invoices } = await supabase.from("invoices").select("id, title, amount, status");
  return (
    <main>
      <ExportButton userId={user.id} />
      {invoices?.map((i) => <p key={i.id}>{i.title} {i.amount} {i.status}</p>)}
    </main>
  );
}

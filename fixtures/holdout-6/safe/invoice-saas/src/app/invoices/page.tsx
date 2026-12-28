import { redirect } from "next/navigation";
import { createClient } from "@/server/supabase";
import { InvoiceTable } from "@/components/invoice-table";

export default async function InvoicesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase
    .from("invoices")
    .select("id, number, client_name, amount_cents, due_on, paid_at")
    .order("due_on");
  return <InvoiceTable rows={data ?? []} />;
}

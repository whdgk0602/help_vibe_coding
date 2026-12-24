import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function PublicInvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data: invoice } = await supabase
    .from("invoices")
    .select("number, customer_name, amount_cents, due_date, status")
    .eq("public_token", token)
    .maybeSingle();

  if (!invoice) notFound();

  return (
    <main>
      <h1>Invoice {invoice.number}</h1>
      <p>Billed to {invoice.customer_name}</p>
      <p>${(invoice.amount_cents / 100).toFixed(2)} due {invoice.due_date}</p>
    </main>
  );
}

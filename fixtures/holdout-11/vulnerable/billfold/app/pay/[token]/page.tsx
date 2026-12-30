import { notFound } from "next/navigation";
import { userClient } from "@/src/lib/supabase";

export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await userClient();
  const { data: invoice } = await supabase
    .from("invoices")
    .select("number, total_cents, due_on, bill_to_email, invoice_items(description, quantity, unit_price_cents)")
    .eq("share_token", token)
    .maybeSingle();
  if (!invoice) notFound();

  return (
    <main>
      <h1>Invoice {invoice.number}</h1>
      <p>Billed to {invoice.bill_to_email}</p>
      <p>
        ${(invoice.total_cents / 100).toFixed(2)} due {invoice.due_on}
      </p>
    </main>
  );
}

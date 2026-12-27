import { createClient } from "@/utils/supabase/server";

export default async function Dashboard() {
  const supabase = await createClient();
  const { data: invoices } = await supabase
    .from("invoices")
    .select("id, invoice_no, client_name, amount_cents, status");
  return (
    <table>
      <tbody>
        {invoices?.map((i) => (
          <tr key={i.id}>
            <td>{i.invoice_no}</td><td>{i.client_name}</td><td>{i.amount_cents / 100}</td><td>{i.status}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

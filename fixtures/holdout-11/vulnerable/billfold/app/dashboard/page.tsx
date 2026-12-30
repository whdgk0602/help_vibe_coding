import { redirect } from "next/navigation";
import { userClient } from "@/src/lib/supabase";

export default async function Dashboard() {
  const supabase = await userClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: balances } = await supabase
    .from("client_balances")
    .select("client_id, name, open_invoices, outstanding_cents")
    .eq("user_id", user.id)
    .order("outstanding_cents", { ascending: false });

  return (
    <ul>
      {balances?.map((b) => (
        <li key={b.client_id}>
          {b.name}: {b.open_invoices} open, ${(b.outstanding_cents / 100).toFixed(2)}
        </li>
      ))}
    </ul>
  );
}

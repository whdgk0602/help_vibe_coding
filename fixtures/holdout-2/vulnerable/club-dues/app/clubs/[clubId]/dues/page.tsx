import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ConfirmButton } from "./ConfirmButton";

export default async function DuesPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: payments } = await supabase
    .from("dues_payments")
    .select("id, depositor_name, amount, dues_month, confirmed_at")
    .eq("club_id", clubId)
    .order("dues_month", { ascending: false });

  return (
    <ul>
      {payments?.map((p) => (
        <li key={p.id}>
          {p.dues_month} {p.depositor_name} {p.amount.toLocaleString()}원
          {!p.confirmed_at && <ConfirmButton paymentId={p.id} clubId={clubId} managerId={user.id} />}
        </li>
      ))}
    </ul>
  );
}

import { createClient } from "@/lib/supabase/server";
import CancelButton from "./cancel-button";

export default async function ReservationsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data } = await supabase
    .from("appointments")
    .select("id, reserved_at, status, pets(name)")
    .eq("guardian_id", user!.id)
    .order("reserved_at");

  return (
    <ul>
      {data?.map((a: any) => (
        <li key={a.id}>
          {a.pets?.name} · {new Date(a.reserved_at).toLocaleString("ko-KR")} · {a.status}
          <CancelButton id={a.id} />
        </li>
      ))}
    </ul>
  );
}

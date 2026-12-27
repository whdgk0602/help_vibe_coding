import { createClient } from "@/lib/supabase/server";
import { ReminderButton } from "./reminder-button";

export default async function StaffPage() {
  const supabase = createClient();
  const { data: rows } = await supabase
    .from("appointments")
    .select("id, doctor_name, starts_at, status")
    .order("starts_at");

  return (
    <main>
      <h1>예약 현황</h1>
      <ReminderButton />
      <ul>
        {rows?.map((r) => (
          <li key={r.id}>{r.starts_at} / {r.doctor_name} / {r.status}</li>
        ))}
      </ul>
    </main>
  );
}

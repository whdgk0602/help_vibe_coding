import { createClient } from "@/utils/supabase/server";
import { StatusButtons } from "./status-buttons";

export default async function QueuePage() {
  const supabase = await createClient();
  const { data } = await supabase.from("appointments").select("id, starts_at, symptom, status").order("starts_at");
  return (
    <ul>
      {data?.map((a) => (
        <li key={a.id}>
          {a.starts_at} {a.symptom} [{a.status}] <StatusButtons id={a.id} />
        </li>
      ))}
    </ul>
  );
}

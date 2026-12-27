import { createClient } from "@/lib/supabase/server";
import { reserve } from "./actions";

export default async function ReservePage() {
  const supabase = await createClient();
  const { data: clinics } = await supabase.from("clinics").select("id, name, district");
  return (
    <form action={reserve}>
      <select name="clinicId">
        {clinics?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.district})</option>)}
      </select>
      <input name="name" placeholder="이름" required />
      <input name="phone" placeholder="연락처" required />
      <input name="visitAt" type="datetime-local" required />
      <textarea name="symptom" placeholder="증상" />
      <button>예약하기</button>
    </form>
  );
}

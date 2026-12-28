import { createClient } from "@/lib/supabase/server";
import { addEntry } from "./household/actions";

export default async function Home() {
  const supabase = await createClient();
  const { data: homes } = await supabase.from("households").select("id, name").limit(1);
  const home = homes?.[0];
  if (!home) return <a href="/household/new">가계부 만들기</a>;
  const { data: entries } = await supabase.from("entries").select("*").eq("household_id", home.id).order("spent_on");
  return (
    <main>
      <h1>{home.name}</h1>
      <form action={addEntry.bind(null, home.id)}>
        <input name="category" required />
        <input name="amount" type="number" required />
        <input name="memo" />
        <button>추가</button>
      </form>
      {entries?.map((e) => <p key={e.id}>{e.spent_on} {e.category} {e.amount}원</p>)}
    </main>
  );
}

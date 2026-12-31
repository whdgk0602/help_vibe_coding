import { createClient } from "@/lib/supabase/server";
import { CloseButton } from "./CloseButton";

export default async function MoimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: moim } = await supabase.from("moims").select("*").eq("id", id).single();
  const { data: rsvps } = await supabase.from("rsvps").select("id, real_name, companions").eq("moim_id", id);
  if (!moim) return <p>없는 모임이에요.</p>;
  return (
    <main>
      <h1>{moim.title}</h1>
      <ul>{rsvps?.map((r) => <li key={r.id}>{r.real_name} (+{r.companions})</li>)}</ul>
      <CloseButton moimId={moim.id} isHost={moim.host_id === user?.id} />
    </main>
  );
}

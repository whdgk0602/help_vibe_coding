import { redirect } from "next/navigation";
import { getSupabase } from "@/lib/supabase-server";
import { closeGroupBuy, markPaid } from "./actions";

export default async function HostPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const supabase = await getSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: groupBuy } = await supabase.from("group_buys").select("*").eq("id", id).single();
  if (groupBuy?.host_id !== user.id) redirect("/");

  const { data: orders } = await supabase.from("orders").select("*").eq("group_buy_id", id);
  return (
    <main>
      <h1>{groupBuy.title}</h1>
      <form action={closeGroupBuy.bind(null, id)}><button>마감하기</button></form>
      {orders?.map((o) => (
        <form key={o.id} action={markPaid.bind(null, id, o.id)}>
          {o.receiver_name} / {o.address} <button>입금 확인</button>
        </form>
      ))}
    </main>
  );
}

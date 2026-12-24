import { createSessionClient } from "@/utils/supabase/server";
import { DeleteButton } from "./DeleteButton";

export default async function ListingsPage() {
  const supabase = await createSessionClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: listings } = await supabase
    .from("sitter_listings")
    .select("id, headline, hourly_rate, sitter_id")
    .eq("accepting", true);

  return (
    <ul>
      {listings?.map((l) => (
        <li key={l.id}>
          {l.headline} (${l.hourly_rate}/h)
          {user?.id === l.sitter_id && <DeleteButton id={l.id} />}
        </li>
      ))}
    </ul>
  );
}

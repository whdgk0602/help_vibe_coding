import { createClient } from "@/lib/supabase/server";

export default async function Shop() {
  const supabase = await createClient();
  const { data: products } = await supabase.from("products").select("id, name, roast, price_cents");
  return (
    <ul>
      {products?.map((p) => (
        <li key={p.id}>
          {p.name} ({p.roast}) ${(p.price_cents / 100).toFixed(2)}
        </li>
      ))}
    </ul>
  );
}

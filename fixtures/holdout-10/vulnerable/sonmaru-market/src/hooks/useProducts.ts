import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type Product = { id: string; slug: string; name: string; price: number; image_url: string | null };

export function useProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  useEffect(() => {
    supabase
      .from("products")
      .select("id, slug, name, price, image_url")
      .gt("stock", 0)
      .then(({ data }) => setProducts((data as Product[]) ?? []));
  }, []);
  return products;
}

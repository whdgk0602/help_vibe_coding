"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

export async function createListing(formData: FormData) {
  const supabase = await createClient();
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data.user) redirect("/login");

  const { data: listing, error } = await supabase
    .from("listings")
    .insert({
      seller_id: data.user.id,
      title: String(formData.get("title")),
      description: String(formData.get("description") ?? ""),
      price: Number(formData.get("price")),
    })
    .select("id")
    .single();

  if (error) throw new Error("상품을 등록하지 못했습니다.");
  redirect(`/items/${listing.id}`);
}

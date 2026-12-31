"use server";

import { revalidatePath } from "next/cache";
import { asAdmin, asUser } from "@/lib/supabase.server";

export async function acceptOffer(offerId: string) {
  const supabase = await asUser();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "로그인이 필요해요." };

  const db = asAdmin();
  const { data: offer } = await db.from("offers").select("id, listing_id, status").eq("id", offerId).maybeSingle();
  if (!offer || offer.status !== "open") return { error: "이미 처리된 제안이에요." };

  const { data: listing } = await db.from("listings").select("seller_id").eq("id", offer.listing_id).single();
  if (listing?.seller_id !== user.id) return { error: "판매자만 수락할 수 있어요." };

  await db.from("offers").update({ status: "accepted" }).eq("id", offer.id);
  await db.from("listings").update({ status: "reserved" }).eq("id", offer.listing_id);
  revalidatePath("/my/listings");
  return { ok: true };
}

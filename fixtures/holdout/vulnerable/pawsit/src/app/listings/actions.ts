"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServiceClient, createSessionClient } from "@/utils/supabase/server";

const listingSchema = z.object({
  headline: z.string().min(5).max(120),
  description: z.string().max(2000).optional(),
  hourlyRate: z.coerce.number().min(0),
});

export async function createListing(formData: FormData) {
  const supabase = await createSessionClient();
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data.user) {
    return { error: "Please sign in first" };
  }

  const parsed = listingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Check the form" };

  const { error } = await supabase.from("sitter_listings").insert({
    sitter_id: data.user.id,
    headline: parsed.data.headline,
    description: parsed.data.description,
    hourly_rate: parsed.data.hourlyRate,
  });
  if (error) return { error: error.message };

  revalidatePath("/listings");
  return { success: true };
}

// Deleting with the session client silently did nothing, so use the service client here
export async function deleteListing(listingId: string) {
  const id = z.string().uuid().parse(listingId);
  const { error } = await createServiceClient().from("sitter_listings").delete().eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/listings");
  return { success: true };
}

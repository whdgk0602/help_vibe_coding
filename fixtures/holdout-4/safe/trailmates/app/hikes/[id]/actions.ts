"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { serverSupabase } from "@/utils/supabase";

export type SignupState = { message: string };

export async function joinHike(hikeId: string, _prev: SignupState, form: FormData): Promise<SignupState> {
  const supabase = serverSupabase(cookies());
  const { data } = await supabase.auth.getUser();
  const me = data.user;
  if (!me) return { message: "Please sign in to join this hike." };

  const { error } = await supabase
    .from("hike_signups")
    .insert({ hike_id: hikeId, user_id: me.id, note: String(form.get("note") ?? "") });

  if (error?.code === "23505") return { message: "You already joined." };
  if (error) return { message: "Could not join, try again." };
  revalidatePath(`/hikes/${hikeId}`);
  return { message: "See you on the trail!" };
}

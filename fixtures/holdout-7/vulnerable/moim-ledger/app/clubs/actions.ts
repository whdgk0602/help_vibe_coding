"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function createClub(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const name = String(formData.get("name") ?? "").trim();
  const { data: club, error } = await supabaseAdmin
    .from("clubs")
    .insert({ name })
    .select("id")
    .single();
  if (error) throw new Error("모임을 만들지 못했습니다");

  await supabaseAdmin
    .from("club_members")
    .insert({ club_id: club.id, user_id: user.id, role: "treasurer" });
  redirect(`/clubs/${club.id}`);
}

export async function joinClub(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const code = String(formData.get("code") ?? "").trim();
  const { data: club } = await supabaseAdmin
    .from("clubs")
    .select("id")
    .eq("invite_code", code)
    .maybeSingle();
  if (!club) throw new Error("초대 코드가 올바르지 않습니다");

  await supabaseAdmin.from("club_members").insert({ club_id: club.id, user_id: user.id });
  redirect(`/clubs/${club.id}`);
}

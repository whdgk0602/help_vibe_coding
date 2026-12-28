import { NextResponse } from "next/server";
import { withUser } from "@/lib/with-user";

export const POST = withUser(async (req, { user, supabase }) => {
  const { classId } = await req.json();
  const { error } = await supabase.from("enrollments").insert({ class_id: classId, student_id: user.id });
  if (error) return NextResponse.json({ message: "신청하지 못했습니다." }, { status: 400 });
  return new Response(null, { status: 204 });
});

export const DELETE = withUser(async (req, { user, supabase }) => {
  const classId = new URL(req.url).searchParams.get("classId");
  await supabase.from("enrollments").delete().match({ class_id: classId, student_id: user.id });
  return new Response(null, { status: 204 });
});

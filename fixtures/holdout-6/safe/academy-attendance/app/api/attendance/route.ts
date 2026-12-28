import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser } from "@/lib/with-user";

const Body = z.object({
  classId: z.string().uuid(),
  records: z.array(z.object({
    studentId: z.string().uuid(),
    status: z.enum(["present", "late", "absent"]),
  })).min(1),
});

export const POST = withUser(async (req, { user, supabase }) => {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ message: "잘못된 요청입니다." }, { status: 400 });

  const { classId, records } = parsed.data;
  const { error } = await supabase.from("attendance").upsert(
    records.map((r) => ({
      class_id: classId,
      student_id: r.studentId,
      status: r.status,
      recorded_by: user.id,
    })),
    { onConflict: "class_id,student_id,held_on" },
  );
  if (error) return NextResponse.json({ message: "저장하지 못했습니다." }, { status: 403 });
  return NextResponse.json({ saved: records.length });
});

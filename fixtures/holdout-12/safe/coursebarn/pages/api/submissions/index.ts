import type { NextApiRequest, NextApiResponse } from "next";
import { clientFor } from "@/lib/api";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const supabase = clientFor(req, res);
  const { data } = await supabase.auth.getUser();
  if (!data.user) return res.status(401).json({ error: "Sign in to hand in homework" });

  const { lessonId, answer } = req.body;
  const { error } = await supabase
    .from("submissions")
    .upsert({ lesson_id: lessonId, student_id: data.user.id, answer }, { onConflict: "lesson_id,student_id" });
  if (error) return res.status(403).json({ error: "You are not enrolled in this course" });
  return res.status(200).json({ ok: true });
}
